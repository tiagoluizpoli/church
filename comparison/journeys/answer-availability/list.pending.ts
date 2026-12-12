import { askRafael, openList } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `answer-availability.list.pending`: Intercessão (Deadline in 2 days,
 * amber) and Estacionamento (in 10 days) ask Rafael; Kids is answered.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('two Ministries ask Rafael', async (context) => {
      await askRafael(context, { ministry: 'Intercessão', deadlineDays: 2 });
      await askRafael(context, {
        ministry: 'Estacionamento',
        deadlineDays: 10,
      });
      await openList(context);
    }),
  ],
});
