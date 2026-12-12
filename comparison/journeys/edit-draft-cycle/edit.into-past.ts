import { day, fillCycleForm, toastsGone } from '../_planning/helpers';
import { editDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.edit.into-past`: an empty Draft moved to days that are over. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...editDraft({ empty: true }),
    act('pick days that are over', ({ page }) =>
      fillCycleForm(page, { startDate: day(-90), endDate: day(-80) }),
    ),
    act('press Salvar alterações', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
    toastsGone(),
    act('reload the Cycle', async ({ page }) => {
      await page.reload();
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
  ],
});
