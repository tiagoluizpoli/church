import { editDialog, preview, setEditEdge } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openEdit } from './_open';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `edit-sent-event-times.unchanged`: retype the same end, then Prever. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openEdit('Encontro de casais'),
    act('retype the same end', ({ page }) =>
      setEditEdge(page, { pair: 'event-edit', edge: 'end', time: '21:00' }),
    ),
    act('press Prever', ({ page }) => preview(editDialog(page))),
  ],
});
