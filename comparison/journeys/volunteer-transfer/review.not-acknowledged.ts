import type { PerSide } from '../_lib/invitations';
import { acceptOffer, chooseTransfer, offerColheitaKids } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `volunteer-transfer.review.not-acknowledged`: "Continuar" stays disabled until ticked. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Igreja Colheita offers Kids to the Volunteer', (context) =>
      offerColheitaKids(context, 'volunteer', invitations),
    ),
    act('open the invitation and accept it', (context) =>
      acceptOffer(context, invitations),
    ),
    act('choose Transferir meu perfil de voluntário', async (context) => {
      await chooseTransfer(context);
      if (
        await context.page
          .getByRole('button', { name: 'Continuar' })
          .isEnabled()
      ) {
        throw new Error('Continuar is enabled before the acknowledgement');
      }
    }),
  ],
});
