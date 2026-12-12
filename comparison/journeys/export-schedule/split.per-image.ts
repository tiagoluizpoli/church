import { choose, choosePer, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.split.per-image`: each Semana starts a new image, then a new PDF page. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Separar Semana', ({ page }) =>
      choose(page, 'Separar', 'Semana'),
    ),
    act('choose Por imagem', ({ page }) =>
      choosePer(page, 'semana', 'Por imagem'),
    ),
    act('choose PDF', ({ page }) => choose(page, 'Arquivo', /^PDF/)),
  ],
});
