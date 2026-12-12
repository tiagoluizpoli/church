import {
  editDialog,
  preview,
  setEditEdge,
  TODAY,
  toastsGone,
} from '../_planning/helpers';
import { act } from '@/journey';

/** Moves the Event in the open edit dialog and its one block to 00:00–00:30 today, then confirms. */
export function editIntoPast() {
  return [
    act('set the Event to earlier today', async ({ page }) => {
      await setEditEdge(page, {
        pair: 'event-edit',
        edge: 'start',
        day: TODAY,
        time: '00:00',
      });
      await setEditEdge(page, {
        pair: 'event-edit',
        edge: 'end',
        day: TODAY,
        time: '00:30',
      });
    }),
    act('set its block to earlier today', async ({ page }) => {
      await setEditEdge(page, {
        pair: 'event-edit-block-1',
        edge: 'start',
        day: TODAY,
        time: '00:00',
      });
      await setEditEdge(page, {
        pair: 'event-edit-block-1',
        edge: 'end',
        day: TODAY,
        time: '00:30',
      });
    }),
    act('press Prever', ({ page }) => preview(editDialog(page))),
    act('press Confirmar edição', async ({ page }) => {
      const dialog = editDialog(page);
      await dialog.getByRole('button', { name: 'Confirmar edição' }).click();
      await dialog
        .getByRole('button', { name: 'Salvando…' })
        .waitFor({ state: 'detached' });
    }),
    toastsGone(),
  ];
}
