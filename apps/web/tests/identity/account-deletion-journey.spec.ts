import { m } from '@church/i18n/messages';
import { expect, test } from '@playwright/test';
import { signInPersonaPage } from '@/tests/fixtures/journeys/assign-church';
import { signIn } from '@/tests/fixtures/journeys/identity-actions';
import { loadVolunteerDashboardJourney } from '@/tests/fixtures/journeys/volunteer-dashboard';

const PT = { locale: 'pt-BR' } as const;
const DESKTOP = { width: 1440, height: 900 };

// #1779 — a person deletes their own account the way the screen offers it:
// the user menu, "Minha conta", what happens in each Church, the password and
// the word EXCLUIR. They land signed out with a short confirmation, and the
// same email and password no longer sign in. The journey owns its Church (the
// `volunteer-dashboard` recipe): the Volunteer is a plain member with an
// upcoming Assignment, which the page lists as withdrawn.
test.describe('#1779 — a person deletes their account from Minha conta', () => {
  test('user menu, Minha conta, password and EXCLUIR, signed out, and that sign-in no longer works', async ({
    page,
  }, testInfo) => {
    const journey = loadVolunteerDashboardJourney({ testInfo });
    const { volunteer } = journey.personas;
    await page.setViewportSize(DESKTOP);
    await signInPersonaPage({ page, persona: volunteer });

    await page.goto('/app');
    await page
      .getByRole('button', {
        name: m.user_menu_account_label({ name: volunteer.name }, PT),
      })
      .filter({ visible: true })
      .click();
    await page
      .getByRole('menuitem', { name: m.account_page_title({}, PT) })
      .click();

    await expect(page).toHaveURL(/\/app\/account$/);
    await expect(
      page.getByRole('heading', {
        name: m.account_page_title({}, PT),
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(volunteer.email)).toBeVisible();
    await page
      .getByRole('button', { name: m.account_delete_open({}, PT), exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: journey.church.name, level: 4 }),
    ).toBeVisible();
    await expect(page.getByText(journey.careEvent.title)).toBeVisible();

    const word = m.account_delete_confirm_word({}, PT);
    const submit = page.getByRole('button', {
      name: m.account_delete_title({}, PT),
      exact: true,
    });
    await page
      .getByLabel(m.account_delete_password_label({}, PT))
      .fill(volunteer.password);
    await expect(submit).toBeDisabled();
    await page
      .getByLabel(m.account_delete_confirm_label({ word }, PT))
      .fill(word);
    await submit.click();

    await expect(page).toHaveURL(/\/login\?notice=account-deleted$/);
    await expect(
      page.getByText(m.account_deleted_notice({}, PT)),
    ).toBeVisible();

    await signIn({ page, persona: volunteer });
    await expect(
      page.getByText(m.auth_error_invalid_email_or_password({}, PT)),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
