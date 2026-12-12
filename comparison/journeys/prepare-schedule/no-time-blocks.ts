import { signInAsColheitaAdmin } from '../_lib/invitations';
import { ministryId } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `prepare-schedule.no-time-blocks`: Igreja Colheita sends a Cycle whose
 * only Event is then cancelled and hidden, so its Kids Schedule has no time block.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act(
      'open a Schedule whose only Event is cancelled and hidden',
      async (context) => {
        await signInAsColheitaAdmin(context);
        const cycle = await context.api({
          method: 'POST',
          path: '/api/v1/admin/cycles',
          body: {
            name: 'Janeiro 2027',
            startDate: '2027-01-01',
            endDate: '2027-01-31',
          },
        });
        await context.api({
          method: 'POST',
          path: `/api/v1/admin/cycles/${cycle.id}/events`,
          body: {
            title: 'Culto de Domingo',
            start: '2027-01-10T12:00:00Z',
            end: '2027-01-10T14:00:00Z',
            eventTimeBlocks: [
              {
                label: 'Culto',
                startTime: '2027-01-10T12:00:00Z',
                endTime: '2027-01-10T14:00:00Z',
              },
            ],
          },
        });
        await context.api({
          method: 'POST',
          path: `/api/v1/admin/cycles/${cycle.id}/send`,
        });
        const [event] = await context.query(
          'select id from event where cycle_id = $1',
          [cycle.id],
        );
        await context.api({
          method: 'POST',
          path: `/api/v1/admin/cycles/${cycle.id}/events/${event?.id}/cancel`,
          body: { confirmation: 'cancelar', hidden: true },
        });
        const kids = await ministryId(context, 'Kids', 'igreja-colheita');
        await context.open(`/app/schedules/${kids}/${cycle.id}`);
        await context.page.getByText('Nenhum Horário nesta Escala.').waitFor();
      },
    ),
  ],
});
