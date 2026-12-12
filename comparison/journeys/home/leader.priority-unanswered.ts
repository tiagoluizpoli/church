import {
  addToMinistry,
  fillFocusSchedule,
  personaEmail,
  waitForOutbox,
} from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.leader.priority-unanswered`: Kids's focus Schedule is filled
 * (the automatic proposal, applied), then a newcomer is added and has not
 * answered: the "Agora" card counts them.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('fill Kids and add someone who has not answered', async (context) => {
      await context.signIn('church-owner');
      await fillFocusSchedule(context, 'Kids');
      await addToMinistry(context, {
        email: personaEmail('church-admin'),
        ministry: 'Kids',
        roles: ['Auxiliar'],
      });
      await waitForOutbox(context);
      await context.signIn('leader');
      await context.open('/app');
    }),
  ],
});
