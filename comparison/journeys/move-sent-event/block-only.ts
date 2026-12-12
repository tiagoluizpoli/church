import { sentCycle } from '../_planning/sent';
import { confirmMove, openMove, pressPreview, setStart } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.block-only`: on a phone, move only the Plenária block later. */
export default defineJourney({
  persona: 'church-owner',
  viewport: 'phone',
  steps: [
    ...steps,
    openMove('Conferência · Plenária'),
    setStart('pick a later start', { time: '20:30' }),
    pressPreview(),
    ...confirmMove(),
  ],
});
