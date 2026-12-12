import {
  ACTION_TIMEOUT_MS,
  choose,
  choosePer,
  exportDialog,
  exportSettled,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.file.many-images`: each of Janeiro 2027's five Semanas
 * on its own image, more than 3; "Usar PDF" switches. (The whole Cycle on
 * Cartões para celular is only 3.)
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Separar Semana', ({ page }) =>
      choose(page, 'Separar', 'Semana'),
    ),
    act('choose Por imagem', async ({ page }) => {
      await choosePer(page, 'semana', 'Por imagem');
      await exportDialog(page)
        .getByRole('button', { name: 'Usar PDF' })
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
    act('press Usar PDF', async ({ page }) => {
      await exportDialog(page)
        .getByRole('button', { name: 'Usar PDF' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await exportSettled(page);
    }),
  ],
});
