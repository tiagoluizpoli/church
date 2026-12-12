import { ahead, fillCycleForm, toastsGone } from '../_planning/helpers';
import { editDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.edit.saved`: a new name and a later end day. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...editDraft(),
    act('change the name and end day', ({ page }) =>
      fillCycleForm(page, {
        name: 'Planejamento revisado',
        endDate: ahead(20),
      }),
    ),
    act('press Salvar alterações', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page
        .getByText('Planejamento revisado')
        .filter({ visible: true })
        .first()
        .waitFor();
    }),
    toastsGone(),
  ],
});
