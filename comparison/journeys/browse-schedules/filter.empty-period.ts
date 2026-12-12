import { signInAsColheitaAdmin } from '../_lib/invitations';
import { openList, pickListFilter } from './_list';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `browse-schedules.filter.empty-period`: Igreja Colheita's admin sends
 * its first Cycle, then switches to Passados, which has no Schedules.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("send Igreja Colheita's first Cycle", async (context) => {
      await signInAsColheitaAdmin(context);
      const created = await context.api({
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
        path: `/api/v1/admin/cycles/${created.id}/events`,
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
        path: `/api/v1/admin/cycles/${created.id}/send`,
      });
    }),
    openList(),
    act('switch Período to Passados', ({ page }) =>
      pickListFilter(page, 'Período', 'Passados'),
    ),
  ],
});
