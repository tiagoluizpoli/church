import { expandEvent } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { cancelBlockSteps } from './_block';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `cancel-sent-event.block.confirmed`: cancel one block of Conferência. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
    ...cancelBlockSteps('Abertura'),
  ],
});
