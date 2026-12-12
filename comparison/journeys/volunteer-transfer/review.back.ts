import type { PerSide } from '../_lib/invitations';
import { acceptOffer, chooseTransfer, offerColheitaKids } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `volunteer-transfer.review.back`: "Voltar" from the review returns to the choice. */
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
    act('press Voltar', async ({ page }) => {
      await page.getByRole('button', { name: 'Voltar' }).click();
      await page
        .getByRole('heading', { name: 'Você é membro de Igreja Colheita' })
        .waitFor();
    }),
  ],
});
