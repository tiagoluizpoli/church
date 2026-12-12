import { editDialog, setEditEdge } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openEdit } from './_open';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `edit-sent-event-times.closed`: change the end, then Fechar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openEdit('Encontro de casais'),
    act('end later', ({ page }) =>
      setEditEdge(page, { pair: 'event-edit', edge: 'end', time: '21:30' }),
    ),
    act('press Fechar', async ({ page }) => {
      const dialog = editDialog(page);
      await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
