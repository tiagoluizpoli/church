import { emailOf } from '../_lib/access';
import {
  idOf,
  inviteAdmin,
  type PerSide,
  revokeChurchInvitation,
} from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `review-church-invitation.unavailable`: Lúcia opens an invitation the admin cancelled. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin invites Lúcia and cancels it', async (context) => {
      await context.signIn('church-owner');
      const id = await inviteAdmin(context, emailOf('no-church'));
      await revokeChurchInvitation(context, id);
      invitations[context.side] = id;
      await context.signIn('no-church');
    }),
    act('open the invitation', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page
        .getByText('Este convite não está disponível')
        .waitFor();
    }),
    act('press Voltar', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Voltar' })
        .or(page.getByRole('link', { name: 'Voltar' }))
        .click();
      await page.waitForURL((url) => !url.pathname.includes('/invitations/'));
    }),
  ],
});
