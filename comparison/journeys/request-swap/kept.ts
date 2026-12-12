import {
  answerSwap,
  raiseSwap,
  shiftPath,
  undoWindowsOver,
} from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `request-swap.kept`: the leader kept you on; you may ask again. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap', (ctx) => raiseSwap(ctx, { name: 'Rafael Moura' })),
    signInAs('leader'),
    act('the leader keeps Rafael Moura on', async (ctx) => {
      await answerSwap(ctx, { name: 'Rafael Moura', answer: 'keep' });
      await undoWindowsOver(ctx);
    }),
    signInAs('volunteer'),
    act('open the Shift page', async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page.getByText('Mantido').first().waitFor();
    }),
  ],
});
