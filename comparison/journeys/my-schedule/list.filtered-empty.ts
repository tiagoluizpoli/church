import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.list.filtered-empty`: nothing matches; "Limpar filtros" brings the list back (Otávio). */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act('search an Event that does not exist', async ({ page }) => {
      await page
        .getByRole('searchbox', { name: /Buscar evento/ })
        .fill('Retiro');
      await page
        .getByText('Nenhuma escala corresponde a estes filtros.')
        .waitFor();
    }),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
      await page.waitForURL((url) => !url.searchParams.has('search'));
    }),
  ],
});
