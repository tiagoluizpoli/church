import type { PerSide } from '../_lib/invitations';
import {
  acceptOffer,
  acknowledgeAndContinue,
  chooseTransfer,
  offerColheitaKids,
} from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `volunteer-transfer.confirm.back`: "Voltar" returns to the review, unticked again. */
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
    act('acknowledge and press Continuar', acknowledgeAndContinue),
    act('press Voltar', async ({ page }) => {
      await page.getByRole('button', { name: 'Voltar' }).click();
      await page
        .getByRole('heading', { name: 'Revise a transferência' })
        .waitFor();
    }),
  ],
});
