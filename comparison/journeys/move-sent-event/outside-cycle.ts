import { ahead } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openMove, pressPreview, setStart } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.outside-cycle`: a new start after the Cycle's last day. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openMove('Conferência'),
    setStart('pick a day after the Cycle', { day: ahead(40) }),
    pressPreview(),
  ],
});
