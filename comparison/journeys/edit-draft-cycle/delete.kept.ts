import { closeDialogWith } from '../_planning/helpers';
import { deleteDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.delete.kept`: "Manter rascunho" deletes nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...deleteDraft(),
    act('press Manter rascunho', ({ page }) =>
      closeDialogWith(page, 'Manter rascunho'),
    ),
  ],
});
