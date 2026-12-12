import { addToMinistryAndWaitOutbox } from '../_lib/schedules';
import { openKids, pressRemind } from './_ask';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `ask-for-availability.remind.cooldown`: reminded once; the button waits for its time. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('add a newcomer to Kids, who has not answered', (context) =>
      addToMinistryAndWaitOutbox(context, {
        email: 'silvia.tavares@igreja-semente.test',
        ministry: 'Kids',
        roles: ['Auxiliar'],
      }),
    ),
    signInAs('leader'),
    openKids('Fevereiro 2027', 'assign'),
    act('press Lembrar', (context) => pressRemind(context)),
    act('reload the board', async ({ page }) => {
      await page.reload();
      await page
        .getByRole('heading', { level: 1, name: /Fevereiro 2027/ })
        .waitFor();
      await page
        .getByRole('button', { name: /^Lembrar às/ })
        .first()
        .waitFor();
    }),
  ],
});
