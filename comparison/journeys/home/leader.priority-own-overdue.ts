import {
  addToMinistry,
  dayFromToday,
  personaEmail,
  setDeadline,
  waitForOutbox,
} from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.leader.priority-own-overdue`: Otávio also volunteers in
 * Intercessão, whose Deadline passed yesterday: his own overdue answer leads
 * in "Servindo"; "Liderança" shows only its list.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('Intercessão asks Otávio, already overdue', async (context) => {
      await context.signIn('church-owner');
      await setDeadline(context, {
        ministry: 'Intercessão',
        answerBy: dayFromToday(-1),
      });
      await addToMinistry(context, {
        email: personaEmail('leader'),
        ministry: 'Intercessão',
        roles: ['Intercessor'],
      });
      await waitForOutbox(context);
      await context.signIn('leader');
      await context.open('/app');
    }),
  ],
});
