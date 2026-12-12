import { idOf, type PerSide } from '../_lib/invitations';
import { offerKidsToLucia, openOffer } from './_setup';
import { act, defineJourney } from '@/journey';

const ids = { ministry: {} as PerSide, church: {} as PerSide };

/** Leaf `ministry-invitation.already-accepted`: reopening an accepted offer, then "Continuar". */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin offers Kids to Lúcia', (context) =>
      offerKidsToLucia(context, ids),
    ),
    act('open the invitation and accept it', async (context) => {
      await openOffer(context, idOf(ids.ministry, context.side));
      await context.page.getByRole('button', { name: 'Aceitar' }).click();
      await context.page.waitForURL((url) => url.pathname === '/app');
      const joined = context.page.getByText('Você entrou em Kids').first();
      await joined.waitFor();
      await joined.waitFor({ state: 'detached' });
    }),
    act('open the invitation again', async (context) => {
      await context.open(
        `/app/invitations/ministry/${idOf(ids.ministry, context.side)}`,
      );
      await context.page.getByText(/Você aceitou em/).waitFor();
    }),
    act('press Continuar', async ({ page }) => {
      await page.getByRole('button', { name: 'Continuar' }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
