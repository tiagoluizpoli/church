import { ahead } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { confirmMove, openMove, pressPreview, setStart } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.confirmed.no-clash`: Conferência moved a day later. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openMove('Conferência'),
    setStart('pick the next day', { day: ahead(3) }),
    pressPreview(),
    ...confirmMove(),
  ],
});
