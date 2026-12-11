import { ministryId } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

/** Leaf `my-schedule.full.unavailable`: Rafael opens Projeção's Schedule, a Ministry he is not in. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("open Projeção's Novembro 2026 Schedule", async (context) => {
      const [cycle] = await context.query(
        `select id from cycle where name = 'Novembro 2026'`,
      );
      await context.open(
        `/app/my-schedule/${await ministryId(context, 'Projeção')}/${cycle?.id}`,
      );
    }),
  ],
});
