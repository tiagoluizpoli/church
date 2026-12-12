import { askRafael, openCheck, switchOff, tryToLeave } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.leave.exit`: leaving keeps the marks on the device; reopening restores them. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael; open the request', async (context) => {
      await askRafael(context, { ministry: 'Intercessão' });
      await openCheck(context, { ministry: 'Intercessão' });
    }),
    act('switch two Shifts off', ({ page }) => switchOff(page, 2)),
    act('go to Início', ({ page }) => tryToLeave(page)),
    act('press Sair sem enviar', async ({ page }) => {
      await page.getByRole('button', { name: 'Sair sem enviar' }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
    act('open the request again', async (context) => {
      await openCheck(context, { ministry: 'Intercessão' });
      await context.page
        .getByText('Suas alterações não enviadas foram restauradas')
        .waitFor();
    }),
  ],
});
