import { m } from '@church/i18n/messages';
import { expect, type Page, test } from '@playwright/test';
import { requiredE2eUrl } from '@/tests/fixtures/e2e-urls';
import {
  assignBuilderPath,
  newPersonaContext,
  requirementCellTestId,
  signInPersonaPage,
} from '@/tests/fixtures/journeys/assign-church';
import { loadSwapRequestJourney } from '@/tests/fixtures/journeys/swap-request';

const SERVER_URL = requiredE2eUrl({ variable: 'VITE_SERVER_URL' });
const locale = { locale: 'pt-BR' } as const;

interface OpenNotificationInput {
  page: Page;
  kind: string;
  title: string;
}

/** Waits for the outbox-delivered bell item, then opens it from the bell. */
async function openBellNotification({
  page,
  kind,
  title,
}: OpenNotificationInput): Promise<void> {
  await page.goto('/app/dashboard');
  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          `${SERVER_URL}/api/v1/notifications`,
        );
        if (!response.ok()) return false;
        const body = await response.json();
        return body.items.some((item: { kind: string }) => item.kind === kind);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  await page.reload();
  await page
    .getByRole('button', { name: m.notification_bell_label({}, locale) })
    .click();
  // Home lists the same notification; open it from the bell.
  await page.getByRole('dialog').getByText(title, { exact: true }).click();
}

test('J9 swap request: raise, keep with a reply, raise again, cover through reassignment, told at once', async ({
  browser,
  page,
}, testInfo) => {
  const journey = loadSwapRequestJourney({ testInfo });
  const { ministries, personas } = journey;
  const ministryId = ministries.worship.id;
  const cycleId = journey.cycle.id;
  await signInPersonaPage({ page, persona: personas.leader });
  const volunteerContext = await newPersonaContext({
    browser,
    persona: personas.volunteer,
  });
  const volunteerPage = await volunteerContext.newPage();
  // Two steps: the reason (at least 10 characters), then the confirmation.
  const raise = async (reason: string) => {
    await volunteerPage.goto(`/app/my-schedule/${journey.assignmentId}`);
    await volunteerPage
      .getByRole('button', { name: m.swap_ask({}, locale) })
      .click();
    await volunteerPage
      .getByLabel(m.swap_reason_label({}, locale))
      .fill(reason);
    await volunteerPage
      .getByRole('button', { name: m.swap_continue({}, locale) })
      .click();
    await volunteerPage
      .getByRole('button', { name: m.swap_send({}, locale) })
      .click();
    await expect(
      volunteerPage.getByText(m.swap_sent_title({}, locale)),
    ).toBeVisible({ timeout: 20_000 });
  };
  // Montar escala's header counts the open requests; the board opens them.
  const openCount = page.getByTestId('cycle-builder-swap-request-count');

  // Raise #1; the leader sees the count and follows N7 to the open balloon.
  await raise('Consulta médica');
  await page.goto(assignBuilderPath({ ministryId, cycleId }));
  await expect(openCount).toHaveText('1');
  await openBellNotification({
    page,
    kind: 'swap_request',
    title: m.notification_swap_request_title(
      { volunteerName: personas.volunteer.name },
      locale,
    ),
  });
  await page
    .getByRole('link', {
      name: m.notification_swap_request_action({}, locale),
    })
    .or(
      page.getByRole('button', {
        name: m.notification_swap_request_action({}, locale),
      }),
    )
    .click();
  // The alert opens the board with the request's balloon already open.
  const balloon = page.getByTestId('swap-request-balloon');
  await expect(balloon).toBeVisible();
  await expect(balloon).toContainText('Consulta médica');

  // Manter, with a message: the balloon closes and the tag clears.
  const first = personas.volunteer.name.split(' ')[0] ?? '';
  const keepAction = m.swap_board_keep_action({ name: first }, locale);
  await balloon.getByRole('button', { name: keepAction }).click();
  const reply = 'Preciso de você nesse culto';
  await page
    .getByLabel(m.swap_board_message_label({ name: first }, locale))
    .fill(reply);
  await page.getByRole('button', { name: keepAction }).click();
  await expect(balloon).toBeHidden();
  await expect(page.getByTestId('swap-request-tag')).toHaveCount(0);
  await page.goto(assignBuilderPath({ ministryId, cycleId }));
  await expect(page.getByTestId('cycle-builder')).toBeVisible();
  await expect(openCount).toHaveCount(0);

  // N8 leads the Volunteer to the kept Assignment, with the reply.
  await openBellNotification({
    page: volunteerPage,
    kind: 'swap_request_answered',
    title: m.notification_swap_request_answered_title({}, locale),
  });
  await volunteerPage
    .getByRole('dialog')
    .getByRole('link', {
      name: m.notification_swap_request_answered_action({}, locale),
    })
    .or(
      volunteerPage.getByRole('dialog').getByRole('button', {
        name: m.notification_swap_request_answered_action({}, locale),
      }),
    )
    .click();
  await expect(volunteerPage).toHaveURL(
    new RegExp(`/app/my-schedule/${journey.assignmentId}`),
  );
  await expect(
    volunteerPage.getByText(
      m.swap_kept_leader({ leader: personas.leader.name }, locale),
    ),
  ).toBeVisible();
  await expect(
    volunteerPage.getByText(m.swap_kept_reply({ reply }, locale)),
  ).toBeVisible();

  // Raise again without a cooldown; the leader covers by editing the board, as before the cover step.
  await raise('Imprevisto');
  await page.goto(assignBuilderPath({ ministryId, cycleId }));
  await expect(page.getByTestId('swap-request-tag')).toBeVisible();
  await page
    .getByTestId(
      requirementCellTestId({ requirementId: journey.requirementId }),
    )
    .getByTestId('assignment-chip')
    .click();
  const picker = page.getByTestId('assignment-picker');
  await picker.getByRole('textbox').fill(personas.replacement.name);
  await picker
    .getByTestId('picker-option')
    .filter({ hasText: personas.replacement.name })
    .click();
  await expect(
    page
      .getByTestId(
        requirementCellTestId({ requirementId: journey.requirementId }),
      )
      .getByTestId('assignment-chip'),
  ).toContainText(personas.replacement.name);
  await expect(page.getByTestId('swap-request-tag')).toHaveCount(0);
  await page.goto(assignBuilderPath({ ministryId, cycleId }));
  await expect(page.getByTestId('cycle-builder')).toBeVisible();
  await expect(openCount).toHaveCount(0);
  // Both people were told at once, so there is nothing left to send.
  const sendUpdates = m.builder_send_updates({ count: 0 }, locale).split('(');
  await expect(
    page.getByRole('button', { name: sendUpdates[0]?.trim() }),
  ).toHaveCount(0);

  // Covered requester reaches the Volunteer at once, outside schedule updated.
  await openBellNotification({
    page: volunteerPage,
    kind: 'swap_request_covered',
    title: m.notification_swap_request_covered_title({}, locale),
  });
  await expect(volunteerPage.getByRole('dialog')).toContainText(
    m
      .notification_swap_request_covered_body(
        { leaderName: personas.leader.name, shift: '' },
        locale,
      )
      .trim(),
  );
  await volunteerContext.close();
});
