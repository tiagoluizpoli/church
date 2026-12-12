import { editDialog, preview, setEditEdge } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openEdit } from './_open';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `edit-sent-event-times.changed-after-preview`: a change after Prever hides Confirmar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openEdit('Encontro de casais'),
    act('end later', async ({ page }) => {
      await setEditEdge(page, {
        pair: 'event-edit',
        edge: 'end',
        time: '21:30',
      });
      await setEditEdge(page, {
        pair: 'event-edit-block-1',
        edge: 'end',
        time: '21:30',
      });
    }),
    act('press Prever', ({ page }) => preview(editDialog(page))),
    act('end later again', ({ page }) =>
      setEditEdge(page, {
        pair: 'event-edit-block-1',
        edge: 'end',
        time: '21:15',
      }),
    ),
  ],
});
