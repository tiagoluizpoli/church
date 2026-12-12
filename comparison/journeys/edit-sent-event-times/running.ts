import {
  editDialog,
  preview,
  setEditEdge,
  toastsGone,
} from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openEdit } from './_open';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle(undefined, { open: 'current' });

/** Leaf `edit-sent-event-times.running`: the running Event gets a later end. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openEdit('Dia de oração'),
    act('end the Event and its morning block later', async ({ page }) => {
      await setEditEdge(page, {
        pair: 'event-edit',
        edge: 'end',
        time: '23:30',
      });
      await setEditEdge(page, {
        pair: 'event-edit-block-2',
        edge: 'end',
        time: '12:30',
      });
    }),
    act('press Prever', ({ page }) => preview(editDialog(page))),
    act('press Confirmar edição', async ({ page }) => {
      const dialog = editDialog(page);
      await dialog.getByRole('button', { name: 'Confirmar edição' }).click();
      await dialog.getByTestId('edit-result').waitFor();
    }),
    toastsGone(),
  ],
});
