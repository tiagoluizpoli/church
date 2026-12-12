import { answerSwap, assignmentByName, raiseSwap } from '../_schedules';
import { act, defineJourney } from '@/journey';

const shift: Record<string, string> = {};

/**
 * Leaf `request-swap.open.covered-in-undo-window`: the leader took you off; within the
 * 10-second undo window the Shift page still reads as sent.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap', async (ctx) => {
      shift[ctx.side] = (
        await assignmentByName(ctx, { name: 'Rafael Moura' })
      ).id;
      await raiseSwap(ctx, { name: 'Rafael Moura' });
    }),
    // One step: the page must be captured before the window ends.
    act(
      'the leader answers, and Rafael Moura opens the Shift at once',
      async (ctx) => {
        await ctx.signIn('leader');
        await answerSwap(ctx, { name: 'Rafael Moura', answer: 'cover' });
        await ctx.signIn('volunteer');
        await ctx.open(`/app/my-schedule/${shift[ctx.side]}`);
        await ctx.page.getByText('Pedido de troca enviado').first().waitFor();
      },
    ),
  ],
});
