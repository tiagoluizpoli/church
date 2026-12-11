import { churchId } from '../_lib/churches';
import { act, defineJourney } from '@/journey';

/** Leaf `home.arrival.access-denied`: a link to a Church you cannot open; the notice survives a reload. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open a link naming Igreja Colheita', async (context) => {
      await context.open(
        `/app/people?church=${await churchId(context, 'igreja-colheita')}`,
      );
      await context.page.waitForURL((url) =>
        url.searchParams.has('accessDenied'),
      );
    }),
    act('reload the page', ({ page }) =>
      page.reload({ waitUntil: 'load' }).then(() => undefined),
    ),
  ],
});
