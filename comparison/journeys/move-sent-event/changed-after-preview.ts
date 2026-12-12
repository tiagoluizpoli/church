import { ahead } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openMove, pressPreview, setStart } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.changed-after-preview`: a new start after Prever hides Confirmar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openMove('Conferência'),
    setStart('pick the next day', { day: ahead(3) }),
    pressPreview(),
    setStart('pick another time', { time: '20:00' }),
  ],
});
