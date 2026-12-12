import { ministryId } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.unknown-schedule`: an unknown Cycle id, then a Draft Cycle. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open Kids with an unknown Cycle', async (context) => {
      const kids = await ministryId(context, 'Kids');
      await context.open(
        `/app/schedules/${kids}/00000000-0000-4000-8000-000000000000`,
      );
      await context.page
        .getByText('Não encontramos o que você pediu.')
        .waitFor();
    }),
    act('open Kids in a Draft Cycle', async (context) => {
      const draft = await context.api({
        method: 'POST',
        path: '/api/v1/admin/cycles',
        body: {
          name: 'Março 2027',
          startDate: '2027-03-01',
          endDate: '2027-03-31',
        },
      });
      await context.open(
        `/app/schedules/${await ministryId(context, 'Kids')}/${draft.id}`,
      );
      await context.page
        .getByText('Não encontramos o que você pediu.')
        .waitFor();
    }),
  ],
});
