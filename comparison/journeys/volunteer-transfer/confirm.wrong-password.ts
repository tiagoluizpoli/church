import type { PerSide } from '../_lib/invitations';
import {
  acceptOffer,
  acknowledgeAndContinue,
  CONFIRM,
  chooseTransfer,
  fillConfirm,
  offerColheitaKids,
} from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `volunteer-transfer.confirm.wrong-password`: a wrong password moves nothing. */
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
    act('confirm with a wrong password', async (context) => {
      await fillConfirm(context, {
        password: 'senha-errada-123',
        churchName: 'Igreja Colheita',
      });
      await context.page.getByRole('button', { name: CONFIRM }).click();
      await context.page
        .getByText('Essa senha não confere. Tente novamente.')
        .waitFor();
    }),
  ],
});
