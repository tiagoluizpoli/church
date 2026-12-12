import { perSide, seededCycle, setup } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycles = perSide<{ sent: string; past: string }>();

/** Leaf `edit-draft-cycle.not-draft`: a Sent and a closed Cycle offer no edit or delete. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('find the seeded Cycles', cycles, async (context) => ({
      sent: await seededCycle(context, 'sent'),
      past: await seededCycle(context, 'past'),
    })),
    act('open the Sent Cycle', async ({ open, page, side }) => {
      await open(`/app/cycles/${cycles.get(side).sent}`);
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
    act('open the closed Cycle', async ({ open, page, side }) => {
      await open(`/app/cycles/${cycles.get(side).past}`);
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
  ],
});
