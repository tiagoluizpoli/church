import { act, defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.desktop.collapse`: the sidebar shrinks to icons and stays so after a reload. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app', 'open Home'),
    act('press Recolher barra lateral', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Recolher barra lateral' })
        .click();
      await page
        .getByRole('button', { name: 'Expandir barra lateral' })
        .waitFor();
    }),
    act('reload the page', async ({ page }) => {
      await page.reload({ waitUntil: 'load' });
      await page
        .getByRole('button', { name: 'Expandir barra lateral' })
        .waitFor();
    }),
    act('press Expandir barra lateral', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Expandir barra lateral' })
        .click();
      await page
        .getByRole('button', { name: 'Recolher barra lateral' })
        .waitFor();
    }),
  ],
});
