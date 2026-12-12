import { emailOf } from '../_lib/access';
import {
  idOf,
  inviteToKids,
  type PerSide,
  signInAsColheitaAdmin,
} from '../_lib/invitations';
import { openOffer } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `ministry-invitation.decline.to-home`: the Volunteer of Igreja Semente
 * declines Igreja Colheita's Kids offer and lands on Home with "Convite recusado".
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Igreja Colheita offers Kids to the Volunteer', async (context) => {
      await signInAsColheitaAdmin(context);
      const offer = await inviteToKids(
        context,
        emailOf('volunteer'),
        'igreja-colheita',
      );
      invitations[context.side] = offer.ministryInvitation;
      await context.signIn('volunteer');
    }),
    act('open the invitation', (context) =>
      openOffer(context, idOf(invitations, context.side)),
    ),
    act('press Recusar', ({ page }) =>
      page.getByRole('button', { name: 'Recusar' }).click(),
    ),
    act('confirm Sim, recusar', async ({ page }) => {
      await page.getByRole('button', { name: 'Sim, recusar' }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
