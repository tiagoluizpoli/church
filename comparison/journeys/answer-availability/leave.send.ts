import {
  answered,
  askRafael,
  openCheck,
  switchOff,
  tryToLeave,
} from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.leave.send`: sending from the leave dialog lands on the list. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael; open the request', async (context) => {
      await askRafael(context, { ministry: 'Intercessão' });
      await openCheck(context, { ministry: 'Intercessão' });
    }),
    act('switch two Shifts off', ({ page }) => switchOff(page, 2)),
    act('go to Início', ({ page }) => tryToLeave(page)),
    act('press Enviar resposta in the dialog', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Enviar resposta' })
        .click();
      await answered(page);
    }),
  ],
});
