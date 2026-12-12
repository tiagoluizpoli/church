import { cancelEvent, openRowMenu } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle((context, { cycleId, casais }) =>
  cancelEvent(context, cycleId, casais.eventId),
);

/** Leaf `edit-sent-event-times.not-offered`: a cancelled Event offers no "Editar horários". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('open the cancelled Event menu', ({ page }) =>
      openRowMenu(page, 'Encontro de casais'),
    ),
  ],
});
