import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.duplicate-names`: Rafael renames himself after
 * Otávio, both placed on Kids · Janeiro 2027.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('Rafael takes the name Otávio Guimarães', async (context) => {
      await context.signIn('volunteer');
      await context.api({
        method: 'POST',
        path: '/api/auth/update-user',
        body: { name: 'Otávio Guimarães' },
      });
      await context.signIn('leader');
      await openBoard(context);
    }),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      await exportDialog(page)
        .getByText('Dois voluntários com o mesmo nome')
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
  ],
});
