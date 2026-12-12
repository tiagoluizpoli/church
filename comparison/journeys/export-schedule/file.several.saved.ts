import {
  ACTION_TIMEOUT_MS,
  chooseLayout,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.file.several.saved`: several images saved as one .zip; Exportar closes. */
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
    act('choose Um arquivo .zip', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Um arquivo .zip' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page
        .getByRole('dialog', { name: 'Exportar escala' })
        .waitFor({ state: 'detached', timeout: 60_000 });
    }),
  ],
});
