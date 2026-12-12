import { openCheck, sendAnswer, switchOff } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.confirmed.save-changes`: one Shift changed and sent with "Enviar alterações". */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Kids · Fevereiro 2027', (context) =>
      openCheck(context, { ministry: 'Kids' }),
    ),
    act('switch one Shift', ({ page }) => switchOff(page, 1)),
    act('press Enviar alterações', ({ page }) =>
      sendAnswer(page, 'Enviar alterações'),
    ),
  ],
});
