import {
  ACTION_TIMEOUT_MS,
  chooseLayout,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.file.several.cancel`: Cancelar saves nothing and keeps Exportar open. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Cartões para celular', ({ page }) =>
      chooseLayout(page, 'Cartões para celular'),
    ),
    act('press Baixar', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Baixar', exact: true })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page
        .getByRole('alertdialog')
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
    act('choose Cancelar', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancelar' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page
        .getByRole('alertdialog')
        .waitFor({ state: 'detached', timeout: ACTION_TIMEOUT_MS });
      await exportDialog(page).waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
  ],
});
