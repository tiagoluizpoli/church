import { m } from '@church/i18n/messages';
import { expect, test } from '@playwright/test';
import { signInPersonaPage } from '@/tests/fixtures/journeys/assign-church';
import { loadVolunteerDashboardJourney } from '@/tests/fixtures/journeys/volunteer-dashboard';

const LONG = ' com um nome comprido demais para caber numa linha da tabela';
const ONE_LINE_PX = 30;

test('a long Notification is cut, keeps its actions in view and reads whole on focus', async ({
  page,
}, testInfo) => {
  const journey = loadVolunteerDashboardJourney({ testInfo });
  const { ministryName } = journey.notification;
  const longName = `${ministryName}${LONG.repeat(3)}`;
  // Only the words grow: the stored Notification stays as the journey seeded it.
  await page.route(/\/api\/v1\/notifications(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({
      response,
      body: body.replaceAll(ministryName, longName),
    });
  });
  await signInPersonaPage({ page, persona: journey.personas.volunteer });
  await page.goto('/app/notifications');

  const table = page.getByRole('grid');
  const eye = table.locator('[data-notification-open]');
  for (const width of [1024, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(eye).toBeInViewport({ ratio: 1 });
  }

  const title = m.email_invitation_serve_title(
    { ministryName: longName },
    { locale: 'pt-BR' },
  );
  await table.getByRole('row').filter({ hasText: longName }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-slot="tooltip-content"]')).toContainText(
    title,
  );

  // A touch tablet has no hover: the same text wraps instead of being cut.
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(eye).toBeInViewport({ ratio: 1 });
  const line = table.getByText(title, { exact: true });
  await expect
    .poll(() => line.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(0);
  await expect
    .poll(() => line.evaluate((el) => el.getBoundingClientRect().height))
    .toBeGreaterThan(ONE_LINE_PX);
});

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
  const title = m.email_invitation_serve_title(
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
