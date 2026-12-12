import { day } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openMove, pressPreview, setStart } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle(undefined, { open: 'current' });

/** Leaf `move-sent-event.window-closed`: the running Event cannot be moved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openMove('Dia de oração'),
    setStart('pick a new start tomorrow', { day: day(1) }),
    pressPreview(),
  ],
});
