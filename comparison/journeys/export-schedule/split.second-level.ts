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

/** Leaf `export-schedule.split.second-level`: Setor, then Semana inside it, never more separate than Setor. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Separar Setor', ({ page }) => choose(page, 'Separar', 'Setor')),
    act('choose Por imagem', ({ page }) =>
      choosePer(page, 'setor', 'Por imagem'),
    ),
    act('press Separar também por', async ({ page }) => {
      await exportDialog(page)
        .getByRole('button', { name: '+ Separar também por…' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await exportSettled(page);
    }),
    act('choose Semana as the second split', ({ page }) =>
      choose(page, 'Separar também por', 'Semana'),
    ),
  ],
});
