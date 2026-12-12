import { openCheck } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.confirmed.unchanged`: an answered request with nothing changed. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Kids · Fevereiro 2027', async (context) => {
      await openCheck(context, { ministry: 'Kids' });
      await context.page.getByText('Nada mais a fazer').first().waitFor();
    }),
  ],
});
