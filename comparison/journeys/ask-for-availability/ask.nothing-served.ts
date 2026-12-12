import { openDecember } from './_ask';
import { defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.nothing-served`: Recepção serves no time block of the Cycle. */
export default defineJourney({
  persona: 'church-admin',
  steps: openDecember({ persona: 'church-admin', ministry: 'Recepção' }),
});
