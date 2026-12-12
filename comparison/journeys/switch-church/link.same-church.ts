import { churchId } from '../_lib/churches';
import { act, defineJourney } from '@/journey';

/** Leaf `switch-church.link.same-church`: a link naming the Church you are in opens normally. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open a link to Pessoas naming Igreja Semente', async (context) => {
      await context.open(
        `/app/people?church=${await churchId(context, 'igreja-semente')}`,
      );
      await context.page.waitForURL((url) => url.pathname === '/app/people');
    }),
  ],
});
