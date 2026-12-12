import { expandEvent, openRowMenu } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { cancelBlockSteps } from './_block';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `cancel-sent-event.block.every-block`: both blocks cancelled; the Event stays. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
    ...cancelBlockSteps('Abertura'),
    ...cancelBlockSteps('Plenária'),
    act('open the Conferência menu', ({ page }) =>
      openRowMenu(page, 'Conferência'),
    ),
  ],
});
