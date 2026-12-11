import {
  idOf,
  type PerSide,
  revokeMinistryInvitation,
} from '../_lib/invitations';
import { offerKidsToLucia } from './_setup';
import { act, defineJourney } from '@/journey';

const ids = { ministry: {} as PerSide, church: {} as PerSide };

/** Leaf `ministry-invitation.unavailable`: Lúcia opens an offer the admin cancelled. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin offers Kids to Lúcia and cancels it', async (context) => {
      await offerKidsToLucia(context, ids);
      await context.signIn('church-owner');
      await revokeMinistryInvitation(context, {
        ministry: 'Kids',
        id: idOf(ids.ministry, context.side),
      });
      await context.signIn('no-church');
    }),
    act('open the invitation', async (context) => {
      await context.open(
        `/app/invitations/ministry/${idOf(ids.ministry, context.side)}`,
      );
      await context.page
        .getByText('Este convite não está disponível')
        .waitFor();
    }),
  ],
});
