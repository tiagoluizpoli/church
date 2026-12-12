import { openByAddress } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.no-church`: sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('open Kids Fevereiro 2027', async (context) => {
      await openByAddress(context, 'Kids', 'Fevereiro 2027');
      await context.page.getByText('Sem acesso à Igreja').first().waitFor();
    }),
  ],
});
