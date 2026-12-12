import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.groups.none`: Kids has no Event groups: "Uma lista só", no Grupo split. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      await exportDialog(page)
        .getByText('Uma lista só')
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
    act('open Separar', async ({ page }) => {
      await exportDialog(page)
        .getByRole('combobox', { name: 'Separar' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page
        .getByRole('option', { name: 'Semana' })
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
      if (await page.getByRole('option', { name: 'Grupo' }).count())
        throw new Error('Grupo is offered');
    }),
  ],
});
