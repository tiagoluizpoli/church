import { cycleId, ministryId } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.picker.none-left`: the notice names only Ministries the leader no longer leads. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the picker for Projeção and Intercessão', async (context) => {
      const ids = [
        await ministryId(context, 'Projeção'),
        await ministryId(context, 'Intercessão'),
      ];
      await context.open(
        `/app/schedules?cycleId=${await cycleId(context, 'Fevereiro 2027')}&ministryIds=${ids.join(',')}`,
      );
      await context.page
        .getByText('Você não lidera mais nenhum destes ministérios.')
        .waitFor();
    }),
  ],
});
