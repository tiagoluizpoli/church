import { askRafael, openCheck, switchOff } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.pending.all-available-undo`: "Desfazer" right after "Disponível para tudo" brings the marks back. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael; open the request', async (context) => {
      await askRafael(context, { ministry: 'Intercessão' });
      await openCheck(context, { ministry: 'Intercessão' });
    }),
    act('switch two Shifts off', ({ page }) => switchOff(page, 2)),
    act('press Disponível para tudo', async ({ page }) => {
      await page.getByRole('button', { name: 'Disponível para tudo' }).click();
      await page
        .getByRole('button', { name: 'Desfazer', exact: true })
        .waitFor();
    }),
    act('press Desfazer', async ({ page }) => {
      await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
      await page
        .getByRole('button', { name: 'Disponível para tudo' })
        .waitFor();
    }),
  ],
});
