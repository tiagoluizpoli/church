import { addToMinistry, personaEmail, waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `my-schedule.list.empty`: Sílvia joins Recepção, which takes part in no
 * Cycle: nothing scheduled and no published Schedule.
 */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('Sílvia joins Recepção', async (context) => {
      await addToMinistry(context, {
        email: personaEmail('church-admin'),
        ministry: 'Recepção',
        roles: ['Recepcionista'],
      });
      await waitForOutbox(context);
      await context.open('/app/my-schedule');
    }),
  ],
});
