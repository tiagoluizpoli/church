import { m } from '@church/i18n/messages';
import { expect, test } from '@playwright/test';
import { signInPersonaPage } from '@/tests/fixtures/journeys/assign-church';
import { loadVolunteerDashboardJourney } from '@/tests/fixtures/journeys/volunteer-dashboard';

test('US2: bell shows unread count, opens dropdown, deep-links, and views full history', async ({
  page,
}, testInfo) => {
  // The journey owns its Volunteer persona, published schedule and
  // notification: no other spec's decline or publish reaches this dashboard.
  const journey = loadVolunteerDashboardJourney({ testInfo });
  await signInPersonaPage({ page, persona: journey.personas.volunteer });
  await page.goto('/');

  const bellTrigger = page.getByRole('button', {
    name: m.notification_bell_label({}, { locale: 'pt-BR' }),
  });
  await expect(bellTrigger).toBeVisible();

  // The journey owns the Volunteer's only notification, so the unread count
  // is exact.
  await expect(bellTrigger.locator('[data-slot="badge"]')).toHaveText('1');

  await bellTrigger.click();
  const title = m.notification_ministry_invitation_title(
    { ministryName: journey.notification.ministryName },
    { locale: 'pt-BR' },
  );
  // Home lists the same notification; the bell's own list is the one under test.
  const bell = page.getByRole('dialog');
  await expect(bell.getByText(title, { exact: true })).toBeVisible();

  const viewAllLink = bell.getByRole('link', {
    name: m.home_updates_see_all({}, { locale: 'pt-BR' }),
  });
  await expect(viewAllLink).toHaveAttribute('href', '/app/notifications');

  // A click goes straight to the invitation and marks it read: no detail modal.
  await bell.getByText(title, { exact: true }).click();
  await expect(page).toHaveURL(/\/invitations\/ministry\//);
  await expect(bellTrigger.locator('[data-slot="badge"]')).toHaveCount(0);

  await page.goto('/app/notifications');
  await expect(
    page.getByRole('button', {
      name: m.notification_mark_all_read({}, { locale: 'pt-BR' }),
    }),
  ).toBeVisible();
  // The page renders the table and the phone cards at once, one hidden by CSS.
  await expect(
    page.getByText(title, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
});
