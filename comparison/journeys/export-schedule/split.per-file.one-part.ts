import {
  choose,
  choosePer,
  download,
  exportDialog,
  exportSettled,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.split.per-file.one-part`: Por arquivo, the second Semana chosen and saved alone. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Separar Semana', ({ page }) =>
      choose(page, 'Separar', 'Semana'),
    ),
    act('choose Por arquivo', ({ page }) =>
      choosePer(page, 'semana', 'Por arquivo'),
    ),
    act('press Próxima parte', async ({ page }) => {
      await exportDialog(page)
        .getByRole('button', { name: 'Próxima parte' })
        .click();
      await exportSettled(page);
    }),
    act('press Baixar esta parte', ({ page }) =>
      download(page, 'Baixar esta parte'),
    ),
  ],
});
