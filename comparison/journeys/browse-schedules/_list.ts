import type { Page } from '@playwright/test';
import { OPEN_CYCLE } from '@/app-calls';
import { act, navigate, type Step } from '@/journey';

/** Waits until the Schedules list (or its empty message) has loaded. */
export async function listLoaded(page: Page) {
  await page
    .getByText('Carregando Escalas dos ministérios…')
    .waitFor({ state: 'detached' });
  await page
    .getByRole('row')
    .nth(1)
    .or(page.getByText('Nenhuma escala corresponde aos filtros.'))
    .or(page.getByText(OPEN_CYCLE.noSchedules))
    .waitFor();
}

/** Opens the list (with a query string) and waits for it. */
export function openList(query = '', name = 'open the Schedules list'): Step {
  return act(name, async ({ open, page }) => {
    await open(`/app/schedules${query}`);
    await listLoaded(page);
  });
}

/** Picks an option of one of the list's filters and waits for the list. */
export async function pickListFilter(
  page: Page,
  filter: string,
  option: string,
) {
  await page.getByRole('combobox', { name: filter }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await page.waitForURL(() => true);
  await listLoaded(page);
}

/** Types in "Buscar" and waits for the filtered list. */
export async function search(page: Page, text: string) {
  await page.getByRole('searchbox', { name: 'Buscar' }).fill(text);
  await page.waitForURL((url) => url.search.includes('search='));
  await listLoaded(page);
}

export { navigate };
