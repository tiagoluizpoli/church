import { cancelEvent, openRowMenu } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle((context, { cycleId, casais }) =>
  cancelEvent(context, cycleId, casais.eventId),
);

/** Leaf `move-sent-event.not-offered`: a cancelled Event offers no move. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('open the cancelled Event menu', ({ page }) =>
      openRowMenu(page, 'Encontro de casais'),
    ),
  ],
});
