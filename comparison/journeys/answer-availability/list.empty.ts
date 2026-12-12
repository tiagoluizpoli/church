import { removeFromMinistry } from '../_lib/schedules';
import { addToMinistry, personaEmail } from '../_lib/scheduling';
import { openList } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `answer-availability.list.empty`: Helena joins Recepção, which has
 * asked nobody, and leaves Kids and Projeção, which withdraws their requests.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('Helena serves only where nobody was asked', async (context) => {
      const email = personaEmail('church-owner');
      await addToMinistry(context, {
        email,
        ministry: 'Recepção',
        roles: ['Recepcionista'],
      });
      await removeFromMinistry(context, { email, ministry: 'Kids' });
      await removeFromMinistry(context, { email, ministry: 'Projeção' });
      await openList(context);
    }),
  ],
});
