import { idOf, type PerSide } from '../_lib/invitations';
import { offerKidsToLucia, openOffer } from './_setup';
import { act, defineJourney } from '@/journey';

const ids = { ministry: {} as PerSide, church: {} as PerSide };

/** Leaf `ministry-invitation.accept.whole-offer`: accepting joins the Church and Kids at once. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin offers Kids to Lúcia', (context) =>
      offerKidsToLucia(context, ids),
    ),
    act('open the invitation', (context) =>
      openOffer(context, idOf(ids.ministry, context.side)),
    ),
    act('press Aceitar', async ({ page }) => {
      await page.getByRole('button', { name: 'Aceitar' }).click();
      await page.waitForURL((url) => url.pathname === '/app');
      // The toast is the leaf's message; it closes on a timer, so let it go.
      const joined = page.getByText('Você entrou em Kids').first();
      await joined.waitFor();
      await joined.waitFor({ state: 'detached' });
    }),
  ],
});
