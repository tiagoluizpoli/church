import { markEndedCycles } from '../_lib/schedules';
import { editorShown, openHorarios } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.past-cycle`: Novembro 2026 is marked ended; read only. */
export default defineJourney({
  persona: 'leader',
  steps: [
    markEndedCycles('leader'),
    openHorarios('Kids', 'Novembro 2026'),
    act('expand every week and open a served block', async ({ page }) => {
      await page.getByRole('button', { name: 'Expandir tudo' }).click();
      await page
        .getByRole('row')
        .filter({ hasText: /turnos? · / })
        .first()
        .getByRole('link')
        .click();
      await editorShown(page);
    }),
  ],
});
