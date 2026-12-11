import { PASSWORD } from '../_lib/access';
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

/**
 * Leaf `volunteer-transfer.confirm.wrong-login`: another login signs in on
 * this browser (another tab) before the confirm, so the invitation is for
 * another account.
 */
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
    act('the Leader signs in on another tab', ({ signIn }) => signIn('leader')),
    act('confirm', async (context) => {
      await fillConfirm(context, {
        password: PASSWORD,
        churchName: 'Igreja Colheita',
      });
      await context.page.getByRole('button', { name: CONFIRM }).click();
      await context.page
        .getByText('Este convite pertence a outra conta.')
        .waitFor();
    }),
  ],
});
