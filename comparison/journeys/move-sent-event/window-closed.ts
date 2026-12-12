import { day } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openMove, pressPreview, setStart } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.window-closed`: the running Event cannot be moved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openMove('Dia de oração'),
    setStart('pick a new start in three days', { day: day(3) }),
    pressPreview(),
  ],
});
