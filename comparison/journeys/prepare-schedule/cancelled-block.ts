import { schedulePath } from '../_lib/schedules';
import { openHorarios } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.cancelled-block`: struck through in the list; its link is read only. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Fevereiro 2027'),
    act('follow a link to the cancelled block', async (context) => {
      const rows = await context.query(
        `select b.id from event_time_block b join event e on e.id = b.event_id
         join cycle c on c.id = e.cycle_id
         where c.name = 'Fevereiro 2027' and (b.status = 'cancelled' or e.status = 'cancelled')
         order by b.start_time limit 1`,
      );
      const base = await schedulePath(context, {
        ministry: 'Kids',
        cycle: 'Fevereiro 2027',
      });
      await context.open(`${base}/slots/${rows[0]?.id}`);
      await context.page
        .getByText(
          'Este horário foi cancelado. A preparação está disponível apenas para consulta.',
        )
        .waitFor();
    }),
  ],
});
