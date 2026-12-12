import {
  answerSwap,
  assignmentByName,
  raiseSwap,
  undoWindowsOver,
} from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

const shift: Record<string, string> = {};

/** Leaf `request-swap.not-offered.left`: after a cover took you off, the Shift page says "Você saiu desta escala". */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap', async (ctx) => {
      shift[ctx.side] = (
        await assignmentByName(ctx, { name: 'Rafael Moura' })
      ).id;
      await raiseSwap(ctx, { name: 'Rafael Moura' });
    }),
    signInAs('leader'),
    act('the leader takes Rafael Moura off', async (ctx) => {
      await answerSwap(ctx, { name: 'Rafael Moura', answer: 'cover' });
      await undoWindowsOver(ctx);
    }),
    signInAs('volunteer'),
    act('open the Shift page', async (ctx) => {
      await ctx.open(`/app/my-schedule/${shift[ctx.side]}`);
      await ctx.page.getByText('Você saiu desta escala').first().waitFor();
    }),
  ],
});
