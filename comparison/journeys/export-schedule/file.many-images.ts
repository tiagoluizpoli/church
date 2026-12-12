import {
  chooseLayout,
  exportDialog,
  exportSettled,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.file.many-images`: Cartões para celular gives more than 3 images; "Usar PDF" switches. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Cartões para celular', async ({ page }) => {
      await chooseLayout(page, 'Cartões para celular');
      await exportDialog(page)
        .getByRole('button', { name: 'Usar PDF' })
        .waitFor();
    }),
    act('press Usar PDF', async ({ page }) => {
      await exportDialog(page)
        .getByRole('button', { name: 'Usar PDF' })
        .click();
      await exportSettled(page);
    }),
  ],
});
