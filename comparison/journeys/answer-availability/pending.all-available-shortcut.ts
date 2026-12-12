import {
  askRafael,
  NEXT_CYCLE,
  openCheck,
  sendAnswer,
  switchOff,
} from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.pending.all-available-shortcut`: two Shifts off, then "Disponível para tudo", kept and sent. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael; open the request', async (context) => {
      await askRafael(context, { ministry: 'Intercessão', cycle: NEXT_CYCLE });
      await openCheck(context, { ministry: 'Intercessão', cycle: NEXT_CYCLE });
    }),
    act('switch two Shifts off', ({ page }) => switchOff(page, 2)),
    act('press Disponível para tudo', async ({ page }) => {
      await page.getByRole('button', { name: 'Disponível para tudo' }).click();
      await page
        .getByRole('button', { name: 'Desfazer', exact: true })
        .waitFor();
    }),
    act('press Enviar resposta', ({ page }) => sendAnswer(page)),
  ],
});
