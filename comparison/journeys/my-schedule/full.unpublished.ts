import { ministryId } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

/** Leaf `my-schedule.full.unpublished`: Kids's Fevereiro 2027 Schedule is not published yet (Rafael). */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("open Kids's Fevereiro 2027 Schedule", async (context) => {
      const [cycle] = await context.query(
        `select id from cycle where name = 'Fevereiro 2027'`,
      );
      await context.open(
        `/app/my-schedule/${await ministryId(context, 'Kids')}/${cycle?.id}`,
      );
    }),
  ],
});
