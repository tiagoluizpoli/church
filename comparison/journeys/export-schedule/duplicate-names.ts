import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { setUserName } from '@/app-calls';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.duplicate-names`: Rafael renames himself after
 * Otávio, both placed on Kids · Janeiro 2027.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('Rafael takes the name Otávio Guimarães', async (context) => {
      await setUserName(context, {
        email: 'rafael.moura@igreja-semente.test',
        name: 'Otávio Guimarães',
      });
      await openBoard(context);
      // The board itself shows the new name, or the export compares nothing.
      const { page } = context;
      await page.getByText('Otávio Guimarães').nth(1).waitFor();
      await page.getByText('Rafael Moura').first().waitFor({ state: 'hidden' });
    }),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      await exportDialog(page)
        .getByText('Dois voluntários com o mesmo nome')
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
  ],
});
