import { assignmentOf } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/** Leaf `my-schedule.shift.past`: an old link to Rafael's Novembro 2026 Shift. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open a Shift that already ended', async (context) => {
      const past = await assignmentOf(context, {
        email: 'rafael.moura@igreja-semente.test',
        where: 'past',
      });
      await context.open(`/app/my-schedule/${past.id}`);
    }),
  ],
});
