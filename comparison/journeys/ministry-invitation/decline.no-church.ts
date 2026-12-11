import { idOf, type PerSide } from '../_lib/invitations';
import { offerKidsToLucia, openOffer } from './_setup';
import { act, defineJourney } from '@/journey';

const ids = { ministry: {} as PerSide, church: {} as PerSide };

/** Leaf `ministry-invitation.decline.no-church`: Lúcia declines and has no Church to go to. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin offers Kids to Lúcia', (context) =>
      offerKidsToLucia(context, ids),
    ),
    act('open the invitation', (context) =>
      openOffer(context, idOf(ids.ministry, context.side)),
    ),
    act('press Recusar', ({ page }) =>
      page.getByRole('button', { name: 'Recusar' }).click(),
    ),
    act('confirm Sim, recusar', async ({ page }) => {
      await page.getByRole('button', { name: 'Sim, recusar' }).click();
      await page.waitForURL((url) => url.pathname === '/app/no-access');
    }),
  ],
});
