import { clashOnUpcomingCycle, onFirstWednesday } from '../_planning/clash';
import {
  editDialog,
  preview,
  setEditEdge,
  toastsGone,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const { fixture, steps } = clashOnUpcomingCycle();

/** Leaf `edit-sent-event-times.confirmed.clash`: Wednesday retimed onto Sunday 18:30, confirmed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    onFirstWednesday('Editar horários'),
    act('set the Event to Sunday 18:30–20:30', async ({ page, side }) => {
      await editDialog(page).waitFor();
      const day = fixture.get(side).sunday;
      await setEditEdge(page, {
        pair: 'event-edit',
        edge: 'start',
        day,
        time: '18:30',
      });
      await setEditEdge(page, {
        pair: 'event-edit',
        edge: 'end',
        day,
        time: '20:30',
      });
    }),
    act('set its block to Sunday 18:30–20:30', async ({ page, side }) => {
      const day = fixture.get(side).sunday;
      await setEditEdge(page, {
        pair: 'event-edit-block-1',
        edge: 'start',
        day,
        time: '18:30',
      });
      await setEditEdge(page, {
        pair: 'event-edit-block-1',
        edge: 'end',
        day,
        time: '20:30',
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
