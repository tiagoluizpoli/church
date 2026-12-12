import { closeDialogWith, fillCycleForm } from '../_planning/helpers';
import { editDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.edit.cancelled`: change the name, then Cancelar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...editDraft(),
    act('change the name', ({ page }) =>
      fillCycleForm(page, { name: 'Nome descartado' }),
    ),
    act('press Cancelar', ({ page }) => closeDialogWith(page, 'Cancelar')),
  ],
});
