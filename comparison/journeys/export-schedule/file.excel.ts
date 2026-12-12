import { choose, download, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.file.excel`: Layout and Nomes switch off, the sheets show, one workbook is saved. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Excel', ({ page }) => choose(page, 'Arquivo', /^Excel/)),
    act('press Baixar', ({ page }) => download(page, 'Baixar')),
  ],
});
