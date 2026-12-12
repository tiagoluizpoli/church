import { waitForOutbox } from '../_lib/scheduling';
import { cancelInJanuary, choose, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.cancelled.hidden`: an Event and a time block of Kids ·
 * Janeiro 2027 are cancelled and hidden: they are left out of the preview and the files.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('the owner cancels an Event and a time block', async (context) => {
      await cancelInJanuary(context, true);
      await waitForOutbox(context);
      await openBoard(context);
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Excel', ({ page }) => choose(page, 'Arquivo', /^Excel/)),
  ],
});
