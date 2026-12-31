import { m } from '@church/i18n/messages';
import { expect, test } from '@playwright/test';
import { z } from 'zod';
import {
  parseLastJsonLine,
  runE2eServerScript,
} from '@/tests/fixtures/e2e-target';
import { requiredE2eUrl } from '@/tests/fixtures/e2e-urls';
import {
  assignPreparePath,
  newPersonaContext,
  requirementCellTestId,
  signInPersonaPage,
} from '@/tests/fixtures/journeys/assign-church';
import { expectOnlyBodyScrolls } from '@/tests/fixtures/journeys/dialog-shape';
import { loadSchedulePublishJourney } from '@/tests/fixtures/journeys/schedule-publish';

const SERVER_URL = requiredE2eUrl({ variable: 'VITE_SERVER_URL' });

interface ParticipationSummaryResponse {
  id: string;
  state: string;
}

interface ParticipationEventResponse {
  participation: ParticipationSummaryResponse;
}

interface ParticipationResponse {
  events: ParticipationEventResponse[];
}

test('DL4-US4 leader applies a proposal over realistic availability, publishes below full, volunteer sees published slice, sibling ministry stays unpublished', async ({
  browser,
  page,
}, testInfo) => {
  // The journey owns its Cycle and both Participations: publish is
  // cycle-wide, and the sibling Ministry must start (and stay) unpublished.
  const journey = loadSchedulePublishJourney({ testInfo });
  const worshipMinistryId = journey.ministries.worship.id;
  const careMinistryId = journey.ministries.care.id;
  const cycleId = journey.cycle.id;
  const worshipParticipationId = journey.worship.id;
  const careParticipationId = journey.care.id;
  const eventTitle = journey.event.title;
  const volunteerName = journey.personas.volunteer.name;
  const elisaName = journey.pool.elisa.name;
  const peopleNeeded = journey.worship.peopleNeeded;
  await signInPersonaPage({ page, persona: journey.personas.leader });

  await page.goto(
    assignPreparePath({
      ministryId: worshipMinistryId,
      cycleId: cycleId,
    }),
  );

  // A long Church name must leave the mobile header actions reachable.
  await page.setViewportSize({ width: 320, height: 800 });
  const header = page.getByTestId('mobile-top-header');
  const churchName = header.locator('span.truncate').first();
  await churchName.evaluate((element) => {
    element.textContent = 'A very long Church name for a narrow screen';
  });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const fontSize of [100, 125]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}%`;
      }, fontSize);
      const menuBox = await page
        .getByTestId('mobile-drawer-trigger')
        .boundingBox();
      if (!menuBox) throw new Error('Mobile menu is not visible');
      expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width);
      expect(menuBox.width).toBeGreaterThanOrEqual(44);
    }
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await page.setViewportSize({ width: 1280, height: 800 });

  const eventRow = page
    .locator('[data-testid^="prepare-event-time-block-row-"]')
    // The row's way in is the eye, named after the block: "Ver <title>".
    .and(
      page.getByRole('link', {
        name: m.row_actions_view_label(
          { name: eventTitle },
          { locale: 'pt-BR' },
        ),
      }),
    )
    .first();
  await expect(eventRow).toBeVisible();
  // Schedule rows now summarize Time blocks. Check the journey's initial
  // lifecycle state through the retained participation read before publish.
  const initialStateResponse = await page.request.get(
    `${SERVER_URL}/api/v1/prepare/cycles/${cycleId}/participation`,
    { params: { ministryId: worshipMinistryId } },
  );
  expect(initialStateResponse.ok()).toBeTruthy();
  const initialStateBody =
    (await initialStateResponse.json()) as ParticipationResponse;
  expect(
    initialStateBody.events.find(
      (event) => event.participation.id === worshipParticipationId,
    )?.participation.state,
  ).toBe('availability_requested');

  // The Schedules list opens either screen; the leader goes to Montar escala.
  await page.goto('/app/schedules');
  await page
    .getByRole('link', {
      name: m.schedules_open_assign_label(
        { name: `${journey.ministries.worship.name} · ${journey.cycle.name}` },
        { locale: 'pt-BR' },
      ),
    })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(
    `/app/schedules/${worshipMinistryId}/${cycleId}/assign`,
  );

  await expect(page.getByTestId('cycle-builder')).toBeVisible({
    timeout: 15_000,
  });

  const requirement = page.getByTestId(
    requirementCellTestId({
      requirementId: journey.worship.requirementId,
    }),
  );
  await expect(requirement).toContainText(`0/${peopleNeeded}`);

  // Availability (see the recipe): Rafael is free for both Shifts, Elisa only
  // for the first, Davi for none, Caio has not answered and Beatriz was never
  // asked. The scarcest Volunteer goes first, so the proposal is Elisa and
  // Rafael on the first Shift and Rafael on the second, leaving one place open
  // there. Reviewing and discarding it writes nothing; Apply adds exactly the
  // three reviewed Assignments.
  const secondRequirement = page.getByTestId(
    requirementCellTestId({
      requirementId: journey.worshipSecond.requirementId,
    }),
  );
  await expect(secondRequirement).toContainText(
    `0/${journey.worshipSecond.peopleNeeded}`,
  );
  const ptBR = { locale: 'pt-BR' } as const;
  const proposalDialog = page.getByRole('dialog', {
    name: m.builder_proposal_title({}, ptBR),
  });
  const openProposal = async () => {
    await page
      .getByRole('button', { name: m.builder_proposal_open({}, ptBR) })
      .click();
    await expect(proposalDialog).toContainText(
      m.builder_proposal_stat_additions_many({ count: 3 }, ptBR),
    );
  };
  await openProposal();
  // A short window makes even three rows scroll: the list scrolls, not the dialog.
  const viewport = page.viewportSize();
  if (viewport) {
    await page.setViewportSize({ width: viewport.width, height: 420 });
    await expectOnlyBodyScrolls({ dialog: proposalDialog });
    await page.setViewportSize(viewport);
  }
  // Every tab stays mounted; read the one on screen.
  const shiftsTab = proposalDialog.getByRole('tabpanel');
  await expect(shiftsTab.getByText(volunteerName)).toHaveCount(2);
  await expect(shiftsTab.getByText(elisaName)).toHaveCount(1);
  // Unavailable, unanswered and never-asked Volunteers are not suggested.
  for (const excluded of [
    journey.pool.davi.name,
    journey.pool.caio.name,
    journey.personas.other.name,
  ]) {
    await expect(shiftsTab.getByText(excluded)).toHaveCount(0);
  }
  await expect(proposalDialog).toContainText(
    m.builder_proposal_gap_one({}, ptBR),
  );
  await proposalDialog
    .getByRole('button', { name: m.builder_proposal_discard({}, ptBR) })
    .click();
  await expect(proposalDialog).toBeHidden();
  // Closing gives focus back to what opened the surface.
  const proposalButton = page.getByRole('button', {
    name: m.builder_proposal_open({}, ptBR),
  });
  await expect(proposalButton).toBeFocused();
  await expect(requirement).toContainText(`0/${peopleNeeded}`);
  await expect(secondRequirement).toContainText(
    `0/${journey.worshipSecond.peopleNeeded}`,
  );

  await openProposal();
  await proposalDialog
    .getByRole('button', {
      name: m.builder_proposal_apply_count({ selected: 3, total: 3 }, ptBR),
    })
    .click();
  await expect(
    page.getByText(m.builder_proposal_applied({ count: 3 }, ptBR)),
  ).toBeVisible();
  await expect(proposalDialog).toBeHidden();
  await expect(proposalButton).toBeFocused();
  const chips = (cell: typeof requirement) =>
    cell.getByTestId('assignment-chip');
  await expect(chips(requirement)).toHaveCount(2);
  await expect(
    chips(requirement).filter({ hasText: volunteerName }),
  ).toHaveCount(1);
  await expect(chips(requirement).filter({ hasText: elisaName })).toHaveCount(
    1,
  );
  await expect(requirement).toContainText(`2/${peopleNeeded}`);
  await expect(chips(secondRequirement)).toHaveCount(1);
  await expect(chips(secondRequirement)).toContainText(volunteerName);
  await expect(secondRequirement).toContainText(
    `1/${journey.worshipSecond.peopleNeeded}`,
  );
  // Apply does not publish: the Schedule is still open for changes.
  await expect(
    page.getByRole('button', { name: m.builder_proposal_open({}, ptBR) }),
  ).toBeVisible();

  // Below lg, Publicar fills its row and the rest of the action row is in "Mais ações".
  await page.setViewportSize({ width: 390, height: 800 });
  const actionRow = page.getByTestId('cycle-builder-work-bar');
  await actionRow
    .getByRole('button', { name: m.builder_more_actions({}, ptBR) })
    .click();
  await expect(page.getByRole('menuitem')).toHaveText([
    m.export_open({}, ptBR),
    m.builder_proposal_open({}, ptBR),
  ]);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 800 });

  await actionRow
    .getByRole('button', { name: m.builder_ui_publish({}, ptBR) })
    .click();
  const publishDialog = page.getByRole('dialog', {
    name: m.builder_ui_publish_title({}, { locale: 'pt-BR' }),
  });
  // One seat still open — the below-full publish; the confirm authorises it.
  // Caio never answered, and publishing tells every placed Volunteer.
  await expect(publishDialog).toContainText(
    m.prepare_publish_gaps_one({ count: 1 }, ptBR),
  );
  await expect(publishDialog).toContainText(
    m.prepare_publish_unanswered_one({ count: 1 }, ptBR),
  );
  await expect(publishDialog).toContainText(
    m.prepare_publish_notifications({}, ptBR),
  );
  await publishDialog
    .getByRole('button', {
      name: m.builder_ui_publish({}, { locale: 'pt-BR' }),
    })
    .click();
  await expect(
    page.getByText(m.builder_logic_cycle_published({}, { locale: 'pt-BR' })),
  ).toBeVisible();
  // Assistance is not offered for an already-published Schedule, and Publicar is gone.
  await expect(
    page.getByRole('button', { name: m.builder_proposal_open({}, ptBR) }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: m.builder_ui_publish({}, ptBR) }),
  ).toHaveCount(0);
  // With its opener gone, focus goes to the page heading.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  const [worshipStateResponse, careStateResponse] = await Promise.all([
    page.request.get(
      `${SERVER_URL}/api/v1/prepare/cycles/${cycleId}/participation`,
      { params: { ministryId: worshipMinistryId } },
    ),
    page.request.get(
      `${SERVER_URL}/api/v1/prepare/cycles/${cycleId}/participation`,
      { params: { ministryId: careMinistryId } },
    ),
  ]);
  expect(worshipStateResponse.ok()).toBeTruthy();
  expect(careStateResponse.ok()).toBeTruthy();

  const worshipStateBody =
    (await worshipStateResponse.json()) as ParticipationResponse;
  const careStateBody =
    (await careStateResponse.json()) as ParticipationResponse;

  expect(
    worshipStateBody.events.find(
      (event) => event.participation.id === worshipParticipationId,
    )?.participation.state,
  ).toBe('published');
  expect(
    careStateBody.events.find(
      (event) => event.participation.id === careParticipationId,
    )?.participation.state,
  ).toBe('availability_requested');

  const volunteerContext = await newPersonaContext({
    browser,
    persona: journey.personas.volunteer,
  });
  const volunteerPage = await volunteerContext.newPage();

  await volunteerPage.goto(`/app/my-schedule/${worshipMinistryId}/${cycleId}`);
  await expect(volunteerPage.getByText(eventTitle)).toBeVisible();
  // Rafael serves both Events.
  await expect(
    volunteerPage.getByText(journey.worshipSecond.event.title),
  ).toBeVisible();
  // Once per Event's team.
  await expect(
    volunteerPage.getByText(volunteerName, {
      exact: true,
    }),
  ).toHaveCount(2);

  // Replace, undo, then replace again. A person placed for the first time
  // after publishing is told at once (#1469), so each step leaves one pending
  // update: the person who left the spot.
  const choose = async ({ from, name }: { from: string; name: string }) => {
    await chips(requirement).filter({ hasText: from }).click();
    const picker = page.getByTestId('assignment-picker');
    await picker.getByRole('textbox').fill(name);
    await picker.getByTestId('picker-option').filter({ hasText: name }).click();
    await expect(chips(requirement).filter({ hasText: name })).toHaveCount(1);
  };
  const affectedCount = async () => {
    const response = await page.request.get(
      `${SERVER_URL}/api/v1/assign/cycles/${cycleId}/builder`,
      { params: { ministryId: worshipMinistryId } },
    );
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    return body.affectedVolunteerCount;
  };
  const otherName = journey.personas.other.name;
  const sendLabel = m.builder_send_updates_one({}, { locale: 'pt-BR' });
  await choose({ from: volunteerName, name: otherName });
  await expect.poll(affectedCount).toBe(1);
  await expect(page.getByRole('button', { name: sendLabel })).toBeVisible();
  await choose({ from: otherName, name: volunteerName });
  await expect.poll(affectedCount).toBe(1);
  await expect(page.getByRole('button', { name: sendLabel })).toBeVisible();
  await choose({ from: volunteerName, name: otherName });
  await expect.poll(affectedCount).toBe(1);
  await page.getByRole('button', { name: sendLabel }).click();
  await expect(
    page.getByText(m.schedule_updates_sent({}, { locale: 'pt-BR' })),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: sendLabel })).toHaveCount(0);

  const otherContext = await newPersonaContext({
    browser,
    persona: journey.personas.other,
  });
  const otherPage = await otherContext.newPage();
  // The volunteer who left the spot gets the update; the replacement was told at
  // once with "schedule published" (#1469) and nothing changed for them since.
  const openFromBell = async ({
    recipient,
    kind,
    title,
  }: {
    recipient: typeof volunteerPage;
    kind: string;
    title: string;
  }) => {
    await recipient.goto('/app/dashboard');
    await expect
      .poll(
        async () => {
          const response = await recipient.request.get(
            `${SERVER_URL}/api/v1/notifications`,
          );
          if (!response.ok()) return false;
          const body = await response.json();
          return body.items.some(
            (item: { kind: string }) => item.kind === kind,
          );
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    await recipient.reload();
    await recipient
      .getByRole('button', {
        name: m.notification_bell_label({}, { locale: 'pt-BR' }),
      })
      .click();
    // Home lists the same notification; open it from the bell, straight to
    // Minha escala, then read its full words expanded on the Notifications page.
    await recipient
      .getByRole('dialog')
      .getByText(title, { exact: true })
      .click();
    await expect(recipient).toHaveURL(/\/app\/my-schedule$/);
    await recipient.goto('/app/notifications');
    // The full words open in place under the row's chevron.
    await recipient
      .getByRole('row')
      .filter({ hasText: title })
      .getByRole('button', {
        name: m.notification_details_expand({}, { locale: 'pt-BR' }),
      })
      .click();
    await expect(recipient.getByRole('main')).toContainText(eventTitle);
  };
  const ministryName = journey.ministries.worship.name;
  await openFromBell({
    recipient: volunteerPage,
    kind: 'schedule_updated',
    title: m.notification_schedule_updated_title(
      { ministryName },
      { locale: 'pt-BR' },
    ),
  });
  // The removed Shift carries the red "Removido" label in the expanded detail.
  await expect(volunteerPage.getByRole('main')).toContainText(
    m.notification_detail_removed({}, { locale: 'pt-BR' }),
  );
  await openFromBell({
    recipient: otherPage,
    kind: 'schedule_published',
    title: m.notification_schedule_published_title(
      { ministryName },
      { locale: 'pt-BR' },
    ),
  });
  const emailSchema = z.array(
    z.object({
      payload: z.object({ kind: z.string(), to: z.string() }),
      request: z.object({ text: z.string() }),
    }),
  );
  await expect
    .poll(
      () => {
        const output = runE2eServerScript({
          scriptPath: 'tests/e2e/schedule-email-inspector.ts',
          args: [journey.church.id],
          step: 'inspect J8 emails',
        });
        const emails = parseLastJsonLine({ output, schema: emailSchema });
        const published = emails.filter(
          (email) => email.payload.kind === 'schedule.published',
        );
        const updates = emails.filter(
          (email) => email.payload.kind === 'schedule.updated',
        );
        // Published once each to Rafael and Elisa at publish, and to the
        // replacement at their first placement (#1469).
        const publishedTo = published.map(({ payload }) => payload.to).sort();
        const expectedTo = [
          journey.personas.volunteer.email,
          journey.pool.elisa.email,
          journey.personas.other.email,
        ].sort();
        if (publishedTo.join() !== expectedTo.join() || updates.length !== 1)
          return false;
        const removed = updates.find(
          (email) => email.payload.to === journey.personas.volunteer.email,
        );
        return (
          !!removed?.request.text.includes('Removido:') &&
          removed.request.text.includes('/app/my-schedule')
        );
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  await otherContext.close();
  await volunteerContext.close();
});
