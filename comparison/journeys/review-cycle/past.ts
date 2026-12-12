import { api, perSide, setup } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `review-cycle.past`: the closed seeded Cycle is read-only. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('find the closed Cycle', cycle, async (context) => {
      const { cycles } = await api<{ cycles: { id: string }[] }>(
        context,
        'GET',
        '/api/v1/admin/cycles?state=past',
      );
      const id = cycles[0]?.id;
      if (!id) throw new Error('no closed Cycle in the seed');
      return id;
    }),
    act('open the closed Cycle', async ({ open, page, side }) => {
      await open(`/app/cycles/${cycle.get(side)}`);
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
  ],
});
