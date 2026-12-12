import { openHorarios } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.filter.matches`: by name, then by day; the matches and the filters show. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Fevereiro 2027'),
    act('filter by the name Quarta', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'Filtrar por nome' })
        .fill('Quarta');
      await page
        .getByText(/horários? encontrados?/)
        .first()
        .waitFor();
    }),
    act('pick the first day with Events', async ({ page }) => {
      await page
        .getByRole('button', { name: /tem Eventos/ })
        .first()
        .click();
      await page
        .getByText(/^Dia: /)
        .first()
        .waitFor();
    }),
  ],
});
