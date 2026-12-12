import { ministryId } from '../_lib/invitations';
import { cycleId } from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import {
  choose,
  chooseLayout,
  emptyFirstShift,
  KIDS_JANUARY,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.published.empty-block`: Kids sends its published
 * Janeiro 2027 again with nobody on its earliest Shift; the block is a strip in the
 * images and missing in Excel. The seed's Assignments, not a fresh fill: the
 * board orders people by Assignment id, random when new.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('send with the earliest Shift empty', async (context) => {
      await emptyFirstShift(context, KIDS_JANUARY);
      // Already published: the change goes out as an update.
      const cycle = await cycleId(context, KIDS_JANUARY.cycle);
      const ministry = await ministryId(context, KIDS_JANUARY.ministry);
      await context.api({
        method: 'POST',
        path: `/api/v1/assign/cycles/${cycle}/send-updates?ministryId=${ministry}`,
      });
      await waitForOutbox(context);
      await openBoard(context);
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Cartões para celular', ({ page }) =>
      chooseLayout(page, 'Cartões para celular'),
    ),
    act('choose Excel', ({ page }) => choose(page, 'Arquivo', /^Excel/)),
  ],
});
