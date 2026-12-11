import { askForAvailability } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.serving.check-pending`: two requests open, none overdue; the
 * nearest Deadline (Intercessão) leads the "Agora" card.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('two Ministries ask the Volunteer', async (context) => {
      await askForAvailability(context, {
        persona: 'volunteer',
        intercessaoDays: 7,
        estacionamentoDays: 14,
      });
      await context.open('/app');
    }),
  ],
});
