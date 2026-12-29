import { m } from '@church/i18n/messages';
import { expect, type Page, test } from '@playwright/test';
import {
  newPersonaContext,
  signInPersonaPage,
} from '@/tests/fixtures/journeys/assign-church';
import { expectLandscapeDialog } from '@/tests/fixtures/journeys/dialog-shape';
import { fetchJson } from '@/tests/fixtures/journeys/identity-actions';
import { loadPeopleJourney } from '@/tests/fixtures/journeys/people-journey';

// J2 (#682) — People, end to end from the accepted leader and Volunteer J4
// leaves behind: the admin finds the Volunteer, adds a Role that survives a
// reload, then makes the leader a ChurchAdmin, which the leader's next
// authenticated request reflects. #1447 (spec #1421): the admin adds a Church
// Member to Worship from its Membros tab, at once, and the added person reads
// the "added" Notification in the bell. Refusals, blockers and permissions
// are proved below this seam.
const PT = { locale: 'pt-BR' } as const;
/** The e2e undo window holds the Notification 3 s, then the outbox drains it. */
const OUTBOX_NOTIFICATION_TIMEOUT_MS = 15_000;

/** The capabilities answer's rules: each permission held, with its conditions. */
interface CallerCapabilities {
  rules: {
    held: { permission: string; conditions: Record<string, unknown>[] }[];
  };
}

/** Only an Owner or Admin holds it, for the whole Church. */
const CHURCH_ADMIN_PERMISSION = 'core:church-settings.view';

interface OpenPersonInput {
  page: Page;
  name: string;
}

/** Finds a member through the directory search and opens their detail. */
async function openPerson({ page, name }: OpenPersonInput): Promise<void> {
  await page.goto('/app/people');
  await page.getByLabel(m.people_filter_search({}, PT)).fill(name);
  await page.getByLabel(m.people_filter_search({}, PT)).press('Enter');
  await page
    .getByRole('link', { name: m.people_view_label({ name }, PT) })
    .click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

test.describe('J2 — maintain People after joining', () => {
  test("the admin adds a Volunteer's Role and makes the leader a ChurchAdmin", async ({
    page,
    browser,
  }, testInfo) => {
    const journey = loadPeopleJourney({ testInfo });
    const { admin, leader, volunteer } = journey.personas;
    const { worship } = journey.ministries;

    await signInPersonaPage({ page, persona: admin });
    await openPerson({ page, name: volunteer.name });

    await page
      .getByRole('button', {
        name: m.person_ministry_actions_label(
          { name: volunteer.name, ministry: worship.name },
          PT,
        ),
      })
      .click();
    await page
      .getByRole('menuitem', { name: m.people_edit_roles({}, PT) })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('checkbox', { name: worship.roles.vocals.name }),
    ).toBeChecked();
    await expectLandscapeDialog({ dialog });
    await dialog
      .getByRole('checkbox', { name: worship.roles.guitar.name })
      .check();
    await dialog
      .getByRole('button', { name: m.people_roles_save({}, PT) })
      .click();
    await expect(
      page.getByText(m.people_roles_saved_toast({ name: volunteer.name }, PT)),
    ).toBeVisible();

    await page.reload();
    const card = page
      .getByRole('grid', {
        name: m.person_ministries_list_label({ name: volunteer.name }, PT),
      })
      .getByRole('row', { name: new RegExp(worship.name) });
    await expect(card).toContainText(worship.roles.vocals.name);
    await expect(card).toContainText(worship.roles.guitar.name);

    // A leader with a fresh session before the change, so the next request is what changes.
    const leaderContext = await newPersonaContext({ browser, persona: leader });
    try {
      const before = await fetchJson<CallerCapabilities>({
        request: leaderContext.request,
        path: '/api/v1/caller-capabilities',
      });
      expect(
        before.rules.held.map(({ permission }) => permission),
      ).not.toContain(CHURCH_ADMIN_PERMISSION);

      await openPerson({ page, name: leader.name });
      await page
        .getByRole('link', { name: m.person_tab_access({}, PT) })
        .click();
      // On a phone the × that takes a role away is a whole 44px target.
      const desktop = page.viewportSize();
      await page.setViewportSize({ width: 390, height: 844 });
      const remove = page.locator('.access-chip-remove').first();
      await expect
        .poll(async () => (await remove.boundingBox())?.height)
        .toBeGreaterThanOrEqual(44);
      if (desktop) await page.setViewportSize(desktop);
      await page
        .getByRole('button', { name: m.person_access_give({}, PT) })
        .click();
      const give = page.getByRole('dialog');
      await give
        .getByRole('radio', { name: m.access_role_admin({}, PT) })
        .click();
      await expectLandscapeDialog({ dialog: give });
      await give
        .getByRole('button', { name: m.person_access_give({}, PT) })
        .click();
      await expect(
        page.getByText(
          m.person_access_given_toast(
            { name: leader.name, role: m.access_role_admin({}, PT) },
            PT,
          ),
        ),
      ).toBeVisible();

      const after = await fetchJson<CallerCapabilities>({
        request: leaderContext.request,
        path: '/api/v1/caller-capabilities',
      });
      expect(after.rules.held).toContainEqual({
        permission: CHURCH_ADMIN_PERMISSION,
        conditions: [{ churchId: journey.church.id }],
      });
      // The leader now reaches Church-wide People, including the Ministry-less admin.
      const leaderPage = await leaderContext.newPage();
      await openPerson({ page: leaderPage, name: admin.name });
    } finally {
      await leaderContext.close();
    }
  });

  test('the Owner starts passing the Church on, and cancels it', async ({
    page,
  }, testInfo) => {
    // The first admin of a Church is its Owner.
    const { admin: owner, newcomer } = loadPeopleJourney({ testInfo }).personas;
    const { name } = newcomer;
    const transfer = m.person_transfer_action({}, PT);

    await signInPersonaPage({ page, persona: owner });
    await openPerson({ page, name });
    await page.getByRole('link', { name: m.person_tab_access({}, PT) }).click();
    await page.getByRole('button', { name: transfer }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('list', { name: m.person_transfer_you({}, PT) }),
    ).toBeVisible();
    await expectLandscapeDialog({ dialog });
    await dialog.getByRole('button', { name: transfer }).click();
    await expect(dialog).toBeHidden();

    const cancel = page.getByRole('button', {
      name: m.person_transfer_cancel_named({ name }, PT),
    });
    await expect(cancel).toHaveText(m.person_transfer_cancel({}, PT));
    await expect(page.getByRole('button', { name: transfer })).toBeDisabled();
    await cancel.click();

    await expect(cancel).toBeHidden();
    await expect(page.getByRole('button', { name: transfer })).toBeEnabled();
  });

  test('the admin adds a Church Member from the Membros tab, and they see it in the bell', async ({
    page,
    browser,
  }, testInfo) => {
    const journey = loadPeopleJourney({ testInfo });
    const { admin, newcomer } = journey.personas;
    const { worship } = journey.ministries;

    await signInPersonaPage({ page, persona: admin });
    await page.goto(`/app/ministries/${worship.id}/members`);
    await page
      .getByRole('button', { name: m.ministry_add_member_open({}, PT) })
      .click();
    const dialog = page.getByRole('dialog');
    // The radio is visually hidden; its row's name is what a person clicks.
    await dialog.getByText(newcomer.name, { exact: true }).click();
    await expect(
      dialog.getByRole('radio', { name: newcomer.name }),
    ).toBeChecked();
    await expectLandscapeDialog({ dialog });
    await dialog
      .getByRole('checkbox', { name: worship.roles.guitar.name, exact: true })
      .click();
    await dialog
      .getByRole('button', {
        name: m.ministry_add_member_submit_named(
          { name: newcomer.name.split(' ')[0] ?? newcomer.name },
          PT,
        ),
      })
      .click();
    await expect(
      page.getByText(
        m.ministry_add_member_added(
          { name: newcomer.name, ministry: worship.name },
          PT,
        ),
      ),
    ).toBeVisible();
    // In the Ministry at once: the Membros table lists them, no acceptance.
    await expect(
      page
        .getByRole('link', {
          name: m.people_view_label({ name: newcomer.name }, PT),
        })
        .first(),
    ).toBeVisible();

    const newcomerContext = await newPersonaContext({
      browser,
      persona: newcomer,
    });
    try {
      const newcomerPage = await newcomerContext.newPage();
      await newcomerPage.goto('/');
      const bell = newcomerPage.getByRole('button', {
        name: m.notification_bell_label({}, PT),
      });
      const title = m.notification_ministry_added_title(
        { ministryName: worship.name },
        PT,
      );
      const item = newcomerPage
        .getByRole('dialog')
        .getByText(title, { exact: true });
      // Held for the undo window, then drained: reload until the inbox has it.
      await expect
        .poll(
          async () => {
            const inbox = newcomerPage.waitForResponse(
              (response) =>
                new URL(response.url()).pathname === '/api/v1/notifications' &&
                response.request().method() === 'GET',
            );
            await newcomerPage.reload();
            await inbox;
            await bell.click();
            return await item.count();
          },
          { timeout: OUTBOX_NOTIFICATION_TIMEOUT_MS },
        )
        .toBe(1);
      // A click goes straight to Início; the full words are on the page.
      await item.click();
      await expect(newcomerPage).toHaveURL(/\/app$/);
      await newcomerPage.goto('/app/notifications');
      await expect(newcomerPage.getByRole('main')).toContainText(
        m.notification_ministry_added_body_roles(
          { actorName: admin.name, roleNames: worship.roles.guitar.name },
          PT,
        ),
      );
    } finally {
      await newcomerContext.close();
    }
  });
});
