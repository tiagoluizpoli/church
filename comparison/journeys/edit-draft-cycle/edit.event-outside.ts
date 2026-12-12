import { ahead, fillCycleForm } from '../_planning/helpers';
import { editDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.edit.event-outside`: the new start leaves "Retiro de jovens" out. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...editDraft(),
    act('move the start day past the first Event', ({ page }) =>
      fillCycleForm(page, { startDate: ahead(3) }),
    ),
    act('press Salvar alterações', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page.getByTestId('cycle-create-error').waitFor();
    }),
  ],
});
