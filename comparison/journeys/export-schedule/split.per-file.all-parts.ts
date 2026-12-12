import {
  ACTION_TIMEOUT_MS,
  choose,
  choosePer,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.split.per-file.all-parts`: Baixar todas as partes asks .zip or separate, then saves. */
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
    act('press Baixar todas as partes', async ({ page }) => {
      await exportDialog(page)
        .getByRole('button', { name: 'Baixar todas as partes' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page.getByRole('alertdialog').waitFor({ timeout: 60_000 });
    }),
    act('choose Um arquivo .zip', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Um arquivo .zip' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await exportDialog(page).waitFor({ state: 'detached', timeout: 60_000 });
    }),
  ],
});
