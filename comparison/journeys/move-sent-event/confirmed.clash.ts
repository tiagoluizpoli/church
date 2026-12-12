import { clashOnUpcomingCycle, onFirstWednesday } from '../_planning/clash';
import { moveDialog, setMoveStart } from '../_planning/helpers';
import { confirmMove, pressPreview } from './_open';
import { act, defineJourney } from '@/journey';

const { fixture, steps } = clashOnUpcomingCycle();

/** Leaf `move-sent-event.confirmed.clash`: Wednesday moved onto Sunday 18:30, clash withdrawn. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    onFirstWednesday('Prever alteração de horário'),
    act('pick Sunday at 18:30', async ({ page, side }) => {
      await moveDialog(page).waitFor();
      await setMoveStart(page, {
        day: fixture.get(side).sunday,
        time: '18:30',
      });
    }),
    pressPreview(),
    ...confirmMove(),
  ],
});
