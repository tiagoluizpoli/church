import { churchId } from '../_lib/churches';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.arrival.access-denied`: a link to a Church you cannot open lands on
 * Home with the notice, once; a reload drops it (#1604).
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open a link naming Igreja Colheita', async (context) => {
      await context.open(
        `/app/people?church=${await churchId(context, 'igreja-colheita')}`,
      );
      await context.page
        .getByText('Este link não está disponível para sua conta.', {
          exact: false,
        })
        .waitFor();
    }),
    act('reload the page', ({ page }) =>
      page.reload({ waitUntil: 'load' }).then(() => undefined),
    ),
  ],
});
