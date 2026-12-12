import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  exportSettled,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.groups.organize-and-back`: to the Event groups tab and back to Exportar. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('follow Organizar na página do ministério', async ({ page }) => {
      await exportDialog(page)
        .getByRole('link', { name: /^Organizar na página do ministério/ })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page.waitForURL((url) => url.pathname.endsWith('/event-groups'));
      await page
        .getByRole('link', { name: '← Voltar à escala e exportar' })
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
    act('follow Voltar à escala e exportar', async ({ page }) => {
      await page
        .getByRole('link', { name: '← Voltar à escala e exportar' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page.waitForURL((url) => url.pathname.endsWith('/assign'));
      await exportDialog(page).waitFor({ timeout: ACTION_TIMEOUT_MS });
      await exportSettled(page);
    }),
  ],
});
