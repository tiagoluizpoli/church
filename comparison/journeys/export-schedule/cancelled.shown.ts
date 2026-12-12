import { waitForOutbox } from '../_lib/scheduling';
import { cancelInJanuary, choose, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.cancelled.shown`: an Event and a time block of Kids ·
 * Janeiro 2027 are cancelled and kept on show: images and PDFs mark them "Não haverá culto", Excel lists them.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('the owner cancels an Event and a time block', async (context) => {
      await cancelInJanuary(context, false);
      await waitForOutbox(context);
      await openBoard(context);
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Excel', ({ page }) => choose(page, 'Arquivo', /^Excel/)),
  ],
});
