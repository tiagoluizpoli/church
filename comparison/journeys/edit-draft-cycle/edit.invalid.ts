import { day, fillCycleForm } from '../_planning/helpers';
import { editDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.edit.invalid`: a reversed range, a too-long name, a blank name. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...editDraft(),
    act('pick an end day before the start', ({ page }) =>
      fillCycleForm(page, { endDate: day(10) }),
    ),
    act('type a 256-character name', ({ page }) =>
      fillCycleForm(page, { name: 'a'.repeat(256) }),
    ),
    act('clear the name', ({ page }) => fillCycleForm(page, { name: '' })),
  ],
});
