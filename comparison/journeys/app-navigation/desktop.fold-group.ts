import type { Page } from '@playwright/test';
import { act, defineJourney, navigate } from '@/journey';

const sidebar = (page: Page) => page.getByRole('complementary');

/** Leaf `app-navigation.desktop.fold-group`: a folded group stays folded after a reload. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app', 'open Home'),
    act('fold Igreja', async ({ page }) => {
      await sidebar(page)
        .getByRole('button', { name: 'Igreja', exact: true })
        .click();
      await sidebar(page)
        .getByRole('link', { name: 'Pessoas' })
        .waitFor({ state: 'hidden' });
    }),
    act('fold Gerenciar', async ({ page }) => {
      await sidebar(page)
        .getByRole('button', { name: 'Gerenciar', exact: true })
        .click();
      await sidebar(page)
        .getByRole('link', { name: 'Ciclos' })
        .waitFor({ state: 'hidden' });
    }),
    act('reload the page', async ({ page }) => {
      await page.reload({ waitUntil: 'load' });
      await sidebar(page).getByRole('link', { name: 'Minha escala' }).waitFor();
    }),
    act('unfold Igreja', async ({ page }) => {
      await sidebar(page)
        .getByRole('button', { name: 'Igreja', exact: true })
        .click();
      await sidebar(page).getByRole('link', { name: 'Pessoas' }).waitFor();
    }),
  ],
});
