import { fillCycleForm } from '../_planning/helpers';
import { openNewCycle } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-cycle.cancelled`: type a name, then Cancelar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openNewCycle,
    act('type a name', ({ page }) =>
      fillCycleForm(page, { name: 'Ciclo desistido' }),
    ),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
