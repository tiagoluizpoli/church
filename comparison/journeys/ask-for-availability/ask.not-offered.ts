import { markEndedCycles } from '../_lib/schedules';
import { openKids } from './_ask';
import { defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.not-offered`: asked (Fevereiro), published (Janeiro), ended (Novembro). */
export default defineJourney({
  persona: 'leader',
  steps: [
    markEndedCycles('leader'),
    openKids('Fevereiro 2027'),
    openKids('Janeiro 2027'),
    openKids('Novembro 2026'),
  ],
});
