import { fillCycleForm, UPCOMING_START } from '../_planning/helpers';
import { editDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.edit.overlap`: the new start day runs into a seeded Sent Cycle. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...editDraft(),
    act('move the start day into a seeded Cycle', ({ page }) =>
      fillCycleForm(page, { startDate: UPCOMING_START }),
    ),
    act('press Salvar alterações', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page.getByTestId('cycle-create-error').waitFor();
    }),
  ],
});
