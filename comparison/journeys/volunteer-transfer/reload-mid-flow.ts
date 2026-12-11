import type { PerSide } from '../_lib/invitations';
import { acceptOffer, chooseTransfer, offerColheitaKids } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `volunteer-transfer.reload-mid-flow`: a reload on the review goes back to the invitation card. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Igreja Colheita offers Kids to the Volunteer', (context) =>
      offerColheitaKids(context, 'volunteer', invitations),
    ),
    act('open the invitation and accept it', (context) =>
      acceptOffer(context, invitations),
    ),
    act('choose Transferir meu perfil de voluntário', chooseTransfer),
    act('reload the page', async ({ page }) => {
      await page.reload({ waitUntil: 'load' });
      await page.getByRole('button', { name: 'Aceitar' }).waitFor();
    }),
  ],
});
