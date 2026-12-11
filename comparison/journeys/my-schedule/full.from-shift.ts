import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.full.from-shift`: "Ver escala completa" from Rafael's next Shift, then back. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act('open the next Shift', async ({ page }) => {
      await page
        .getByRole('link', { name: /Culto de Domingo/ })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname.split('/').length === 4);
    }),
    act('press Ver escala completa', async ({ page }) => {
      await page.getByRole('link', { name: 'Ver escala completa' }).click();
      await page.waitForURL((url) => url.pathname.split('/').length === 5);
    }),
    act('press Voltar ao seu turno', async ({ page }) => {
      await page.getByRole('link', { name: 'Voltar ao seu turno' }).click();
      await page.waitForURL((url) => url.pathname.split('/').length === 4);
    }),
  ],
});
