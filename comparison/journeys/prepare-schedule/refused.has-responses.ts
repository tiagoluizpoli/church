import { fillHeadcounts, openHorarios, openServed } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.refused.has-responses`: re-splitting answered Shifts is refused. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Fevereiro 2027'),
    act('open the first served block', ({ page }) => openServed(page)),
    act('split it into two equal Shifts', async ({ page }) => {
      await page.getByRole('radio', { name: 'Turnos iguais' }).click();
      await fillHeadcounts(page, '1');
    }),
    act('press Salvar', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar', exact: true }).click();
      await page.getByText('Turnos salvos afetados').waitFor();
    }),
  ],
});
