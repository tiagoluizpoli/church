import { schedulePath } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.unknown-block`: a time block id that is not in the Schedule. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open an unknown time block', async (context) => {
      const base = await schedulePath(context, {
        ministry: 'Kids',
        cycle: 'Fevereiro 2027',
      });
      await context.open(`${base}/slots/00000000-0000-4000-8000-000000000000`);
      await context.page
        .getByText('Não encontramos o que você pediu.')
        .waitFor();
    }),
  ],
});
