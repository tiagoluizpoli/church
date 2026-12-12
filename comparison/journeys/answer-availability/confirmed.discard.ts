import { openCheck, switchOff } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.confirmed.discard`: "Desfazer alterações" returns to the sent answer. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Kids · Fevereiro 2027', (context) =>
      openCheck(context, { ministry: 'Kids' }),
    ),
    act('switch one Shift', ({ page }) => switchOff(page, 1)),
    act('press Desfazer alterações', async ({ page }) => {
      await page.getByRole('button', { name: 'Desfazer alterações' }).click();
      await page.getByText('Nada mais a fazer').first().waitFor();
    }),
  ],
});
