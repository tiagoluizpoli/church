import type { Page } from '@playwright/test';
import { act, type Step } from '@/journey';

/**
 * Shared steps for the People and Ministries journeys (#1564, batch J3).
 * Names and ids come from the `development` seed; see inventory/personas.yaml.
 */

/** SEED_PERSONA_PASSWORD of the development seed, for sign-ins through the form. */
export const SEED_PASSWORD = 'dev-password-123';

/** Signs in through the login form the app sent a signed-out visitor to. */
export function signInThroughForm(email: string): Step {
  return act(`sign in as ${email}`, async ({ page }) => {
    await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
    await page.getByRole('textbox', { name: 'Senha' }).fill(SEED_PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.waitForURL((url) => url.pathname !== '/login');
  });
}

/** Waits until the People list shows its rows (or its empty or error state). */
export async function peopleListed(page: Page) {
  await page
    .getByRole('grid', { name: 'Pessoas' })
    .or(page.getByText('Nenhum membro corresponde a estes filtros.'))
    .or(page.getByText('Não foi possível carregar as pessoas.'))
    .first()
    .waitFor();
}

/** Types into Pessoas' search and waits for the address to keep it. */
export async function searchPeople(page: Page, text: string) {
  await page.getByRole('searchbox', { name: 'Nome ou e-mail' }).fill(text);
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.searchParams.get('search') === text);
  await peopleListed(page);
}

/** Picks an option of one of Pessoas' (or a Ministry's) filter comboboxes. */
export async function pickFilter(page: Page, filter: string, option: string) {
  await page.getByRole('combobox', { name: filter }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Opens a person's page from Pessoas, found by their name. */
export function openPerson(name: string, stepName = `open ${name}`): Step {
  return act(stepName, async ({ open, page }) => {
    await open(`/app/people?search=${encodeURIComponent(name)}`);
    await page.getByRole('link', { name: `Ver ${name}`, exact: true }).click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
  });
}

/** Opens a Ministry from the Ministries page, on one of its tabs. */
export function openMinistry(
  name: string,
  tab?: string,
  stepName = `open ${name}${tab ? ` on ${tab}` : ''}`,
): Step {
  return act(stepName, async ({ open, page }) => {
    await open(`/app/ministries?search=${encodeURIComponent(name)}`);
    await page.getByRole('link', { name: `Ver ${name}`, exact: true }).click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
    if (tab) {
      await page
        .getByRole('navigation', { name: 'Seções do ministério' })
        .getByRole('link', { name: tab })
        .click();
    }
  });
}
