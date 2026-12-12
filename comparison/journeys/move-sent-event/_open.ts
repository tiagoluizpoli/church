import {
  chooseMenuItem,
  moveDialog,
  preview,
  setMoveStart,
  toastsGone,
} from '../_planning/helpers';
import { act } from '@/journey';

/** "Prever alteração de horário" from a row's ⋯ menu. */
export function openMove(row: string) {
  return act(
    `choose Prever alteração de horário on ${row}`,
    async ({ page }) => {
      await chooseMenuItem(page, row, 'Prever alteração de horário');
      await moveDialog(page).waitFor();
    },
  );
}

export function pressPreview() {
  return act('press Prever', ({ page }) => preview(moveDialog(page)));
}

export function setStart(name: string, input: { day?: string; time?: string }) {
  return act(name, ({ page }) => setMoveStart(page, input));
}

export function confirmMove() {
  return [
    act('press Confirmar alteração', async ({ page }) => {
      const dialog = moveDialog(page);
      await dialog.getByRole('button', { name: 'Confirmar alteração' }).click();
      // Done, or refused (an unchanged start) with the reason in the dialog.
      await dialog
        .getByRole('button', { name: 'Alterando…' })
        .waitFor({ state: 'detached' });
    }),
    toastsGone(),
  ];
}
