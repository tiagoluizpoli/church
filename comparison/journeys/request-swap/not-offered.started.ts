import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.not-offered.started`: a Shift that already ended offers no "Pedir troca". */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("open Rafael Moura's last ended Shift", async (ctx) => {
      await ctx.open(
        await shiftPath(ctx, { name: 'Rafael Moura', when: 'ended' }),
      );
      await ctx.page.getByRole('heading', { level: 1 }).waitFor();
    }),
  ],
});
