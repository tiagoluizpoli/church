import { assignmentOf } from '../_lib/scheduling';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.not-serving`: each of the three pages says Vitória serves nowhere. */
export default defineJourney({
  persona: 'member',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act("open the Volunteer's Shift", async (context) => {
      const shift = await assignmentOf(context, {
        email: 'rafael.moura@igreja-semente.test',
      });
      await context.open(`/app/my-schedule/${shift.id}`);
    }),
    act("open the Volunteer's full Schedule", async (context) => {
      const shift = await assignmentOf(context, {
        email: 'rafael.moura@igreja-semente.test',
      });
      await context.open(
        `/app/my-schedule/${shift.ministryId}/${shift.cycleId}`,
      );
    }),
  ],
});
