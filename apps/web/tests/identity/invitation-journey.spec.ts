import { m } from '@church/i18n/messages';
import { expect, type Page, test } from '@playwright/test';
import { requiredE2eUrl } from '@/tests/fixtures/e2e-urls';
import { signInPersonaPage } from '@/tests/fixtures/journeys/assign-church';
import { expectLandscapeDialog } from '@/tests/fixtures/journeys/dialog-shape';
import {
  fetchEmailedJoiningPath,
  fetchJson,
  fetchVolunteerMinistryOptions,
  findListedInvitation,
  joinViaLink,
} from '@/tests/fixtures/journeys/identity-actions';
import { loadInvitationJourney } from '@/tests/fixtures/journeys/invitation-journey';

// J4 (#667) — the Ministry setup invitation journey, end to end: a ChurchAdmin
// invites a leader from Pessoas → Convites, the leader joins from the
// emailed link and code, invites a Volunteer into their own Ministry with
// Roles from the same page, and the Volunteer joins. Cooldowns, caps,
// permissions, revocation and failure copy are proved below this seam.
const PT = { locale: 'pt-BR' } as const;
const PASSWORD = 'correct-horse-battery-staple';

/** The capabilities answer's rules: each permission held, with its conditions. */
interface CallerCapabilities {
  rules: {
    held: { permission: string; conditions: Record<string, unknown>[] }[];
  };
}

/** Only an Owner or Admin holds it, for the whole Church. */
const CHURCH_ADMIN_PERMISSION = 'core:church-settings.view';
/** A leader holds it in each Ministry they lead, and nowhere else. */
const LED_MINISTRY_PERMISSION = 'core:ministries.view';

interface InviteInput {
  page: Page;
  email: string;
  ministryName: string;
  as: 'leader' | 'volunteer';
  roles: string[];
  pickMinistry: boolean;
}

/** Fills the Invite dialog the way a person would and sends the offer. */
async function invite({
  page,
  email,
  ministryName,
  as,
  roles,
  pickMinistry,
}: InviteInput): Promise<void> {
  await page
    .getByRole('button', { name: m.invitations_invite_open({}, PT) })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(m.invitations_invite_email_label({}, PT)).fill(email);
  if (as === 'leader') {
    await dialog
      .getByRole('radio', { name: m.invitations_invite_as_leader({}, PT) })
      .click();
  }
  if (pickMinistry) {
    await page
      .getByRole('combobox', {
        name: m.invitations_invite_ministry_label({}, PT),
      })
      .click();
    await page.getByRole('option', { name: ministryName }).click();
  }
  for (const role of roles) {
    await dialog.getByRole('checkbox', { name: role }).check();
  }
  await expectLandscapeDialog({
    dialog: page.getByRole('dialog', {
      name: m.invitations_invite_title({}, PT),
    }),
  });
  await dialog
    .getByRole('button', { name: m.invitations_invite_submit({}, PT) })
    .click();
  await expect(
    page.getByText(m.invitations_invite_sent_toast({ email }, PT)),
  ).toBeVisible();
}

test.describe('J4 — invite a leader, who invites a Volunteer, and both join', () => {
  test('the admin invites a leader; the leader invites a Volunteer with Roles; both join with the intended authority', async ({
    page,
    browser,
  }, testInfo) => {
    const journey = loadInvitationJourney({ testInfo });
    const { worship } = journey.ministries;
    const baseURL = requiredE2eUrl({ variable: 'PW_WEB_URL' });

    // The admin issues a leader-level offer from Pessoas → Convites.
    await signInPersonaPage({ page, persona: journey.personas.admin });
    await page.goto('/app/people');
    await page
      .getByRole('navigation', { name: m.people_tabs_label({}, PT) })
      .getByRole('link', { name: m.people_tab_invitations({}, PT) })
      .click();
    await expect(page).toHaveURL(/\/app\/people\/invitations$/);
    // The URL changes before the page: wait for Convites itself (#1655).
    await expect(
      page.getByLabel(m.invitations_filter_status({}, PT)),
    ).toBeVisible();
    await invite({
      page,
      email: journey.leaderEmail,
      ministryName: worship.name,
      as: 'leader',
      roles: [],
      pickMinistry: true,
    });
    await expect(
      page.getByRole('row').filter({ hasText: journey.leaderEmail }),
    ).toBeVisible();

    // The joining link is the one the leader's captured T1 carries, and it
    // names the offer the admin's list shows.
    const leaderPath = await fetchEmailedJoiningPath({
      request: page.request,
      email: journey.leaderEmail,
    });
    const leaderOffer = await findListedInvitation({
      request: page.request,
      email: journey.leaderEmail,
    });
    expect(leaderPath).toBe(
      `/invitations/church/${leaderOffer.churchInvitationId}`,
    );

    // The leader joins from that link and the emailed code.
    const leaderContext = await browser.newContext({ baseURL });
    const volunteerContext = await browser.newContext({ baseURL });
    try {
      const leaderPage = await leaderContext.newPage();
      const leaderJoin = await joinViaLink({
        page: leaderPage,
        redemptionPath: leaderPath,
        email: journey.leaderEmail,
        name: 'E2E Leader',
        password: PASSWORD,
        churchName: journey.church.name,
      });
      expect(leaderJoin.kind).toBe('full-success');
      await expect(leaderPage).toHaveURL(/:\d+\/app(\?.*)?$/);

      // The leader leads exactly the invited Ministry, without ChurchAdmin.
      const capabilities = await fetchJson<CallerCapabilities>({
        request: leaderPage.request,
        path: '/api/v1/caller-capabilities',
      });
      const held = capabilities.rules.held;
      expect(held.map(({ permission }) => permission)).not.toContain(
        CHURCH_ADMIN_PERMISSION,
      );
      expect(
        held.find(({ permission }) => permission === LED_MINISTRY_PERMISSION)
          ?.conditions,
      ).toEqual([{ churchId: journey.church.id, ministryId: worship.id }]);

      // The leader invites a Volunteer into their own Ministry with a Role.
      await leaderPage.goto('/app/people/invitations');
      await invite({
        page: leaderPage,
        email: journey.volunteerEmail,
        ministryName: worship.name,
        as: 'volunteer',
        roles: [worship.roles.usher.name],
        pickMinistry: false,
      });
      const volunteerOffer = await findListedInvitation({
        request: leaderPage.request,
        email: journey.volunteerEmail,
      });
      // The Volunteer joins from the link their own captured T1 carries.
      const volunteerPath = await fetchEmailedJoiningPath({
        request: page.request,
        email: journey.volunteerEmail,
      });

      const volunteerPage = await volunteerContext.newPage();
      const volunteerJoin = await joinViaLink({
        page: volunteerPage,
        redemptionPath: volunteerPath,
        email: journey.volunteerEmail,
        name: 'E2E Volunteer',
        password: PASSWORD,
        churchName: journey.church.name,
      });
      expect(volunteerJoin.kind).toBe('full-success');
      expect(volunteerJoin.volunteerId).toEqual(expect.any(String));
      await expect(volunteerPage).toHaveURL(/:\d+\/app(\?.*)?$/);

      const options = await fetchVolunteerMinistryOptions({
        request: volunteerPage.request,
      });
      expect(options.map((option) => option.id)).toEqual([worship.id]);

      // Accepted offers are people now: the leader's Convites no longer lists it.
      await leaderPage.goto('/app/people/invitations');
      await expect(
        leaderPage.getByText(m.invitations_empty({}, PT)),
      ).toBeVisible();
      await expect(leaderPage.getByText(journey.volunteerEmail)).toHaveCount(0);
      // A stored link still opens the accepted invitation read-only, with its Role.
      await leaderPage.goto(
        `/app/people/invitations/ministry/${volunteerOffer.id}`,
      );
      const facts = leaderPage.getByRole('region', {
        name: m.invitation_page_facts_label({}, PT),
      });
      await expect(facts).toContainText(worship.roles.usher.name);
      await expect(
        leaderPage.getByText(m.invitations_status_accepted({}, PT), {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        leaderPage.getByRole('button', { name: m.invitations_revoke({}, PT) }),
      ).toHaveCount(0);
    } finally {
      await leaderContext.close();
      await volunteerContext.close();
    }
  });
});

// #1655: the router keeps the old page on screen while the next route's code
// loads, so a click there lands on the old page's own "Convidar pessoa". The
// dialog opens on that page and vanishes with it. Expected to fail until fixed.
test.describe('J4 — the invite dialog across the Convites page swap', () => {
  test('a dialog opened while Convites loads stays open when the page arrives (#1655)', async ({
    page,
  }, testInfo) => {
    const journey = loadInvitationJourney({ testInfo });
    await signInPersonaPage({ page, persona: journey.personas.admin });
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    // Holds back the Invitations page's module until the test releases it.
    await page.route(/invitation-list-page\.tsx/, async (route) => {
      held = true;
      await released;
      await route.continue();
    });
    await page.goto('/app/people');
    const search = page.getByLabel(m.people_filter_search({}, PT));
    await expect(search).toBeVisible();
    await page
      .getByRole('navigation', { name: m.people_tabs_label({}, PT) })
      .getByRole('link', { name: m.people_tab_invitations({}, PT) })
      .click();
    await expect(page).toHaveURL(/\/app\/people\/invitations$/);
    await expect.poll(() => held).toBe(true);
    await page
      .getByRole('button', { name: m.invitations_invite_open({}, PT) })
      .click();
    const dialog = page.getByRole('dialog', {
      name: m.invitations_invite_title({}, PT),
    });
    // It opens over the old Members page.
    await expect(dialog).toBeVisible();
    await expect(search).toBeVisible();
    release();
    await expect(
      page.getByLabel(m.invitations_filter_status({}, PT)),
    ).toBeVisible();
    // #1655: today the dialog went with the Members page. Declared here, so
    // every step above must really pass.
    test.fail();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  });
});
