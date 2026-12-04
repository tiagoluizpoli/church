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
    name: m.notification_view_all({}, { locale: 'pt-BR' }),
  });
  await expect(viewAllLink).toHaveAttribute('href', '/app/notifications');

  // Selecting opens the detail and marks it read; only Open navigates.
  await bell.getByText(title, { exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText(title, { exact: true })).toBeVisible();
  await expect(bellTrigger.locator('[data-slot="badge"]')).toHaveCount(0);

  // A window shorter than the detail forces the overflow: the detail stays
  // inside the screen with its title, close button and action in reach. The
  // width stays desktop: crossing the bell's breakpoint remounts the detail.
  const shortWindow = { width: 1280, height: 180 };
  await page.setViewportSize(shortWindow);
  // base-ui moves focus into the dialog a frame after it opens.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"]')),
      ),
    )
    .toBe(true);
  // The viewport units settle a frame after the resize: poll the box.
  await expect
    .poll(async () => {
      const box = await sheet.boundingBox();
      return (
        box !== null && box.y >= 0 && box.y + box.height <= shortWindow.height
      );
    })
    .toBe(true);
  await expect(sheet.getByText(title, { exact: true })).toBeInViewport({
    ratio: 1,
  });
  const close = sheet.getByRole('button', {
    name: m.shell_close({}, { locale: 'pt-BR' }),
  });
  await expect(close).toBeInViewport({ ratio: 1 });
  const action = sheet.getByRole('button', {
    name: m.notification_ministry_invitation_action({}, { locale: 'pt-BR' }),
  });
  await expect(action).toBeInViewport({ ratio: 1 });
  await action.click();
  await expect(page).toHaveURL(/\/invitations\/ministry\//);

  await page.goto('/app/notifications');
  await expect(
    page.getByRole('button', {
      name: m.notification_mark_all_read({}, { locale: 'pt-BR' }),
    }),
  ).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});
