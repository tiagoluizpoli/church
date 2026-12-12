import { choose, download, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.file.pdf`: one PDF is saved at once. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose PDF', ({ page }) => choose(page, 'Arquivo', /^PDF/)),
    act('press Baixar', ({ page }) => download(page, 'Baixar')),
  ],
});
