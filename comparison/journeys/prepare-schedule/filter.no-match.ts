import { openHorarios } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.filter.no-match`: a name no time block has. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Fevereiro 2027'),
    act('filter by a name nothing has', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'Filtrar por nome' })
        .fill('Zuleica');
      await page
        .getByText(/Nenhum horário para/)
        .first()
        .waitFor();
    }),
  ],
});
