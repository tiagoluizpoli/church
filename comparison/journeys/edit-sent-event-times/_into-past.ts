import {
  editDialog,
  preview,
  setEditEdge,
  TODAY,
  toastsGone,
} from '../_planning/helpers';
import { act } from '@/journey';

/**
 * Moves the Event in the open edit dialog and each of its `blocks` to
 * 00:00–00:30 today, previews, and confirms when Prever offers it (a version
 * that refuses times already over shows why instead).
 */
export function editIntoPast(blocks = 1) {
  const edge = (pair: string) =>
    act(`set ${pair} to earlier today`, async ({ page }) => {
      await setEditEdge(page, {
        pair,
        edge: 'start',
        day: TODAY,
        time: '00:00',
      });
      await setEditEdge(page, { pair, edge: 'end', day: TODAY, time: '00:30' });
    });
  return [
    edge('event-edit'),
    ...Array.from({ length: blocks }, (_, index) =>
      edge(`event-edit-block-${index + 1}`),
    ),
    act('press Prever', ({ page }) => preview(editDialog(page))),
    act('press Confirmar edição when offered', async ({ page }) => {
      const dialog = editDialog(page);
      const confirm = dialog.getByRole('button', { name: 'Confirmar edição' });
      if (!(await confirm.isVisible())) return;
      await confirm.click();
      await dialog
        .getByRole('button', { name: 'Salvando…' })
        .waitFor({ state: 'detached' });
    }),
    toastsGone(),
  ];
}
