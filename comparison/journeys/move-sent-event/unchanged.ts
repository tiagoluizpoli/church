import { sentCycle } from '../_planning/sent';
import { confirmMove, openMove, pressPreview } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.unchanged`: keep the current start, preview and confirm. */
export default defineJourney({
  persona: 'church-owner',
  steps: [...steps, openMove('Conferência'), pressPreview(), ...confirmMove()],
});
