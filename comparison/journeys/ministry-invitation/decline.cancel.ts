import { idOf, type PerSide } from '../_lib/invitations';
import { offerKidsToLucia, openOffer } from './_setup';
import { act, defineJourney } from '@/journey';

const ids = { ministry: {} as PerSide, church: {} as PerSide };

/** Leaf `ministry-invitation.decline.cancel`: "Recusar", then cancel. */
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
    act('cancel', async ({ page }) => {
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page
        .getByRole('button', { name: 'Sim, recusar' })
        .waitFor({ state: 'detached' });
    }),
  ],
});
