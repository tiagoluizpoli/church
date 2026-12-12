import { closeDialogWith } from '../_planning/helpers';
import { openDraftEvent } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-event.delete.kept`: "Excluir", then "Manter evento". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDraftEvent('Vigília'),
    act('press Excluir', async ({ page }) => {
      await page.getByTestId('event-delete-open').click();
      await page.getByRole('alertdialog').waitFor();
    }),
    act('press Manter evento', ({ page }) =>
      closeDialogWith(page, 'Manter evento'),
    ),
  ],
});
