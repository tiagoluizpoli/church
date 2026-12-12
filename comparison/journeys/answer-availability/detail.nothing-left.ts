import { addCalendarDays, type CalendarDay } from '@church/time';
import { askAvailability } from '../_lib/schedules';
import {
  addToMinistry,
  cancelAndHideEvent,
  personaEmail,
  waitForOutbox,
} from '../_lib/scheduling';
import { openCheck, openFold, sendCycle } from './_setup';
import { act, defineJourney } from '@/journey';
import { renderDay } from '@/side';

const CYCLE = 'Começo do mês';

/**
 * Leaf `answer-availability.detail.nothing-left`: a Cycle from the 1st of
 * this month to today, whose Events still ahead are cancelled and hidden, so
 * every Shift Intercessão asks Rafael about has ended while the Cycle has not.
 * shortcut: needs a gathering between the 1st and yesterday, so it throws on
 * the first days of a month; run with --anchor past them if that bites.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael about days already gone', async (context) => {
      await context.signIn('church-owner');
      const today = renderDay() as CalendarDay;
      const cycleId = await sendCycle(context, {
        name: CYCLE,
        startDate: `${today.slice(0, 8)}01`,
        endDate: today,
      });
      const ahead = await context.query(
        'select id from event where cycle_id = $1 and start > now() order by start',
        [cycleId],
      );
      for (const row of ahead) {
        await cancelAndHideEvent(context, { id: row.id as string, cycleId });
      }
      const gone = await context.query(
        'select count(*)::int as n from event where cycle_id = $1 and "end" <= now()',
        [cycleId],
      );
      if (!gone[0]?.n)
        throw new Error(
          `no gathering between the 1st and ${addCalendarDays({ day: today, days: -1 })}`,
        );
      await askAvailability(context, { ministry: 'Intercessão', cycle: CYCLE });
      await addToMinistry(context, {
        email: personaEmail('volunteer'),
        ministry: 'Intercessão',
        roles: ['Intercessor'],
      });
      await waitForOutbox(context);
      await context.signIn('volunteer');
      await openCheck(context, { ministry: 'Intercessão', cycle: CYCLE });
    }),
    act('open Dias que já passaram', ({ page }) =>
      openFold(page, /que já passa/),
    ),
  ],
});
