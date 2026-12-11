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

/** Leaf `volunteer-transfer.confirm.not-ready`: a wrong name or a short password keeps it disabled. */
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
    act('type the password and a wrong Church name', async (context) => {
      await fillConfirm(context, {
        password: PASSWORD,
        churchName: 'Igreja Colheit',
      });
      if (
        await context.page.getByRole('button', { name: CONFIRM }).isEnabled()
      ) {
        throw new Error('confirm is enabled with a wrong name');
      }
    }),
    act('type the Church name and a short password', async (context) => {
      await fillConfirm(context, {
        password: '1234',
        churchName: 'Igreja Colheita',
      });
      if (
        await context.page.getByRole('button', { name: CONFIRM }).isEnabled()
      ) {
        throw new Error('confirm is enabled with a short password');
      }
    }),
  ],
});
