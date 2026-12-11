import { act, defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.theme`: "Escuro" repaints at once and is kept after a reload. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app', 'open Home'),
    act('open Alternar tema', async ({ page }) => {
      await page.getByRole('button', { name: 'Alternar tema' }).click();
      await page.getByRole('menuitem', { name: 'Escuro' }).waitFor();
    }),
    act('pick Escuro', async ({ page }) => {
      await page.getByRole('menuitem', { name: 'Escuro' }).click();
      await page.locator('html.dark').waitFor({ state: 'attached' });
    }),
    act('reload the page', async ({ page }) => {
      await page.reload({ waitUntil: 'load' });
      await page.locator('html.dark').waitFor({ state: 'attached' });
    }),
    act('pick Sistema', async ({ page }) => {
      await page.getByRole('button', { name: 'Alternar tema' }).click();
      await page.getByRole('menuitem', { name: 'Sistema' }).click();
      await page.locator('html.dark').waitFor({ state: 'detached' });
    }),
  ],
});
