import { editDialog, preview, setEditEdge } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openEdit } from './_open';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `edit-sent-event-times.invalid`: the Event's end before its start. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openEdit('Encontro de casais'),
    act('set the end before the start', ({ page }) =>
      setEditEdge(page, { pair: 'event-edit', edge: 'end', time: '18:00' }),
    ),
    act('press Prever', ({ page }) => preview(editDialog(page))),
  ],
});
