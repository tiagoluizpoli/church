import { removeFirstAssignment } from '../_lib/schedules';
import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  KIDS_JANUARY,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.published.unsent-changes`: someone taken off the
 * seed's published Kids Schedule, not told yet. The seed's Assignments, not
 * a fresh fill: the board orders people by Assignment id, random when new.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('take one person off', async (context) => {
      await removeFirstAssignment(context, KIDS_JANUARY);
      await openBoard(context);
    }),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      await exportDialog(page)
        .getByText('Há mudanças ainda não enviadas aos voluntários')
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
  ],
});
