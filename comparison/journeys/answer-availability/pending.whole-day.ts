import { askRafael, NEXT_CYCLE, openCheck, sendAnswer } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.pending.whole-day`: a Sunday with three Shifts turns off at once, then the answer goes. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Estacionamento asks Rafael; open the request', async (context) => {
      await askRafael(context, {
        ministry: 'Estacionamento',
        cycle: NEXT_CYCLE,
      });
      await openCheck(context, {
        ministry: 'Estacionamento',
        cycle: NEXT_CYCLE,
      });
    }),
    act('press Dia todo indisponível on the first Sunday', async ({ page }) => {
      await page
        .getByRole('button', {
          name: /^Marcar o dia todo como indisponível: /,
        })
        .first()
        .click();
      await page.getByText('Indisponível o dia todo').first().waitFor();
    }),
    act('press Enviar resposta', ({ page }) => sendAnswer(page)),
  ],
});
