import { askRafael, openCheck, switchOff, tryToLeave } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.leave.stay`: "Continuar editando" keeps Rafael on the page with his marks. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael; open the request', async (context) => {
      await askRafael(context, { ministry: 'Intercessão' });
      await openCheck(context, { ministry: 'Intercessão' });
    }),
    act('switch two Shifts off', ({ page }) => switchOff(page, 2)),
    act('go to Início', ({ page }) => tryToLeave(page)),
    act('press Continuar editando', async ({ page }) => {
      await page.getByRole('button', { name: 'Continuar editando' }).click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
  ],
});
