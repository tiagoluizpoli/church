import { exportDialog, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.published.all-sent`: Kids · Janeiro 2027 is published with nothing left to send. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      const dialog = exportDialog(page);
      for (const notice of ['Há mudanças ainda não enviadas', 'Rascunho']) {
        if (await dialog.getByText(notice).count())
          throw new Error(`"${notice}" shows: not every change was sent`);
      }
    }),
  ],
});
