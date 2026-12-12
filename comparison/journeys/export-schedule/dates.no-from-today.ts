import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.dates.no-from-today`: Janeiro 2027 is not the current Cycle. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('open Datas', async ({ page }) => {
      await exportDialog(page)
        .getByRole('combobox', { name: 'Datas' })
        .click({ timeout: 30_000 });
      await page
        .getByRole('option', { name: 'Escolher' })
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
      if (await page.getByRole('option', { name: 'De hoje em diante' }).count())
        throw new Error('"De hoje em diante" is offered');
    }),
  ],
});
