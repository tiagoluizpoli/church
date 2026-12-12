import {
  ACTION_TIMEOUT_MS,
  choose,
  exportDialog,
  openBoard,
  openExport,
  pickDay,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.dates.pick-reversed`: "Escolher" with De 20 after Até 10. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Escolher', ({ page }) => choose(page, 'Datas', 'Escolher')),
    act('pick Até 10', ({ page }) => pickDay(page, 'Até', 10)),
    act('pick De 20', async ({ page }) => {
      await pickDay(page, 'De', 20, false);
      // The server refuses the range: no preview, no file.
      await exportDialog(page)
        .getByRole('alert')
        .first()
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
      await page.waitForTimeout(800);
    }),
  ],
});
