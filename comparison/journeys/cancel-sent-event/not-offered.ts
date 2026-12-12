import { cancelEvent, openCycle, openRowMenu } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { fixture, steps } = sentCycle(
  (context, { cycleId, casais }) =>
    cancelEvent(context, cycleId, casais.eventId),
  { open: 'current' },
);

/** Leaf `cancel-sent-event.not-offered`: a running and a cancelled Event offer no cancel. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('open the running Event menu', ({ page }) =>
      openRowMenu(page, 'Dia de oração'),
    ),
    openCycle('open Ciclo enviado', (side) => fixture.get(side).cycleId),
    act('open the cancelled Event menu', ({ page }) =>
      openRowMenu(page, 'Encontro de casais'),
    ),
  ],
});
