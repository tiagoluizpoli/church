import { m } from '@church/i18n/messages';
import { expect, type Page, test } from '@playwright/test';
import { E2E_UNDO_WINDOW_SECONDS } from '../../../../tooling/env/e2e-environment';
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
/** The server's default outbox poll (OUTBOX_POLL_INTERVAL_MS), unset for e2e. */
const OUTBOX_POLL_MS = 5_000;
const SLACK_MS = 4_000;
/** A held Notification is due at the window's end and sent on the next drain. */
const HELD_NOTIFICATION_TIMEOUT_MS =
  Number(E2E_UNDO_WINDOW_SECONDS) * 1_000 + OUTBOX_POLL_MS + SLACK_MS;

interface OpenNotificationInput {
  page: Page;
  kind: string;
  title: string;
}

/** Waits for the outbox-delivered bell item, then opens its target from the bell. */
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
      { timeout: HELD_NOTIFICATION_TIMEOUT_MS },
    )
    .toBe(true);
  await page.reload();
  await page
    .getByRole('button', { name: m.notification_bell_label({}, locale) })
    .click();
  // Home lists the same notification; open it from the bell.
  await page.getByRole('dialog').getByText(title, { exact: true }).click();
}

test('J9 swap request: ask with a reason, alert, Manter undone, cover from the list, both told after the window', async ({
  browser,
  page,
}, testInfo) => {
  // Waits out two held-Notification windows plus the shared mark steps: past the 90s default.
  test.setTimeout(180_000);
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
  const first = personas.volunteer.name.split(' ')[0] ?? '';
  const replacementFirst = personas.replacement.name.split(' ')[0] ?? '';

  // Two steps: the reason (at least 10 characters), then the confirmation.
  const reason = 'Consulta médica marcada nesse dia';
  await volunteerPage.goto(`/app/my-schedule/${journey.assignmentId}`);
  await volunteerPage
    .getByRole('button', { name: m.swap_ask({}, locale) })
    .click();
  await volunteerPage.getByLabel(m.swap_reason_label({}, locale)).fill(reason);
  await volunteerPage
    .getByRole('button', { name: m.swap_continue({}, locale) })
    .click();
  await volunteerPage
    .getByRole('button', { name: m.swap_send({}, locale) })
    .click();
  await expect(
    volunteerPage.getByText(m.swap_sent_title({}, locale)),
  ).toBeVisible({ timeout: 20_000 });

  // Montar escala's header counts the open request; the alert opens its balloon.
  const openCount = page.getByTestId('cycle-builder-swap-request-count');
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
  const balloon = page.getByTestId('swap-request-balloon');
  await expect(balloon).toBeVisible();
  await expect(balloon).toContainText(reason);

  // Manter, then Desfazer inside the window: the request reopens, nobody is told.
  const keepAction = m.swap_board_keep_action({ name: first }, locale);
  await balloon.getByRole('button', { name: keepAction }).click();
  await page
    .getByLabel(m.swap_board_message_label({ name: first }, locale))
    .fill('Preciso de você nesse culto');
  await page.getByRole('button', { name: keepAction }).click();
  await expect(
    page.getByText(m.swap_board_kept_toast({ name: first }, locale)),
  ).toBeVisible();
  await page
    .getByRole('button', { name: m.undo_toast_action({}, locale) })
    .click();
  await expect(balloon).toBeVisible();
  await expect(balloon).toContainText(reason);

  // Vou ver, then shared: the requester sees who is looking; unshared, the step is gone.
  await balloon
    .getByRole('button', { name: m.swap_board_mark({}, locale) })
    .click();
  const share = balloon.getByRole('checkbox', {
    name: m.swap_board_mark_share({ name: first }, locale),
  });
  await expect(share).not.toBeChecked();
  const progress = volunteerPage.getByRole('list', {
    name: m.swap_progress_label({}, locale),
  });
  const looking = progress.getByText(
    m.swap_progress_looking({ leader: personas.leader.name }, locale),
  );
  await volunteerPage.reload();
  await expect(progress).toContainText(m.swap_progress_decision({}, locale));
  await expect(looking).toHaveCount(0);
  await share.click();
  await expect(share).toBeChecked();
  await volunteerPage.reload();
  await expect(progress.getByRole('listitem')).toHaveText([
    m.swap_progress_sent({}, locale),
    m.swap_progress_looking({ leader: personas.leader.name }, locale),
    m.swap_progress_decision({}, locale),
  ]);
  await share.click();
  await expect(share).not.toBeChecked();
  await volunteerPage.reload();
  await expect(progress.getByRole('listitem')).toHaveText([
    m.swap_progress_sent({}, locale),
    m.swap_progress_decision({}, locale),
  ]);

  // Trocar: the rail asks who takes the spot; Escolher leads to the confirmation.
  await balloon
    .getByRole('button', {
      name: m.swap_board_cover_action({ name: first }, locale),
    })
    .click();
  const rail = page.getByTestId('volunteer-pool');
  await expect(
    rail.getByRole('heading', {
      name: m.swap_board_rail_title({ name: first }, locale),
    }),
  ).toBeVisible();
  await rail
    .getByRole('button', {
      name: m.builder_ui_pick_me_person(
        { name: personas.replacement.name },
        locale,
      ),
    })
    .click();
  const cover = page.getByRole('dialog', {
    name: m.swap_board_cover_title({ name: first }, locale),
  });
  await expect(cover).toBeVisible();
  const requesterMessage = 'Boa consulta, fica tranquilo';
  const placedMessage = 'Obrigada por cobrir esse culto';
  await cover
    .getByLabel(m.swap_board_message_label({ name: first }, locale))
    .fill(requesterMessage);
  await cover
    .getByLabel(m.swap_board_message_label({ name: replacementFirst }, locale))
    .fill(placedMessage);
  await cover
    .getByRole('button', { name: m.swap_board_cover_confirm({}, locale) })
    .click();
  await expect(
    page.getByText(
      m.swap_board_covered_toast(
        { name: first, replacement: replacementFirst },
        locale,
      ),
    ),
  ).toBeVisible();
  const spot = page.getByTestId(
    requirementCellTestId({ requirementId: journey.requirementId }),
  );
  await expect(spot.getByTestId('assignment-chip')).toContainText(
    personas.replacement.name,
  );
  await expect(page.getByTestId('swap-request-tag')).toHaveCount(0);
  await page.goto(assignBuilderPath({ ministryId, cycleId }));
  await expect(page.getByTestId('cycle-builder')).toBeVisible();
  await expect(openCount).toHaveCount(0);

  // After the window: the requester is told, with the leader's message.
  await openBellNotification({
    page: volunteerPage,
    kind: 'swap_request_covered',
    title: m.notification_swap_request_covered_title({}, locale),
  });
  await expect(volunteerPage).toHaveURL(/\/app\/my-schedule$/);
  // The full words open in place on the Notifications page, under the row's chevron.
  await volunteerPage.goto('/app/notifications');
  await volunteerPage
    .getByRole('row')
    .filter({ hasText: m.notification_swap_request_covered_title({}, locale) })
    .getByRole('button', { name: m.notification_details_expand({}, locale) })
    .click();
  await expect(
    volunteerPage
      .getByText(
        m.notification_swap_request_message(
          { message: requesterMessage },
          locale,
        ),
      )
      .filter({ visible: true }),
  ).toBeVisible();
  // The undone Manter never reached them, though its window ended long before.
  const inbox = await volunteerPage.request.get(
    `${SERVER_URL}/api/v1/notifications`,
  );
  const kinds = (await inbox.json()).items.map(
    (item: { kind: string }) => item.kind,
  );
  expect(kinds).not.toContain('swap_request_answered');
  await volunteerContext.close();

  // And the new person, without being told whom they replace.
  const replacementContext = await newPersonaContext({
    browser,
    persona: personas.replacement,
  });
  const replacementPage = await replacementContext.newPage();
  await openBellNotification({
    page: replacementPage,
    kind: 'swap_request_placed',
    title: m.notification_swap_request_placed_title(
      { ministryName: ministries.worship.name },
      locale,
    ),
  });
  await expect(replacementPage).toHaveURL(/\/app\/my-schedule\/[^/]+$/);
  // Their shift says they stepped into a swap, who arranged it and the message (#1521).
  const stepIn = replacementPage.getByRole('region', {
    name: m.swap_replacing_title({}, locale),
  });
  await expect(stepIn).toContainText(
    m.swap_replacing_arranged({ leader: personas.leader.name }, locale),
  );
  await expect(stepIn).toContainText(placedMessage);
  await expect(replacementPage.getByRole('main')).not.toContainText(
    personas.volunteer.name,
  );
  await replacementPage.goto('/app/my-schedule');
  await expect(
    replacementPage.getByText(m.my_schedule_replacing({}, locale)).first(),
  ).toBeVisible();
  await replacementPage.goto('/app/notifications');
  await replacementPage
    .getByRole('row')
    .filter({
      hasText: m.notification_swap_request_placed_title(
        { ministryName: ministries.worship.name },
        locale,
      ),
    })
    .getByRole('button', { name: m.notification_details_expand({}, locale) })
    .click();
  const placed = replacementPage.getByRole('main');
  await expect(placed).toContainText(
    m.notification_swap_request_message({ message: placedMessage }, locale),
  );
  await expect(placed).not.toContainText(personas.volunteer.name);
  await replacementContext.close();
});
