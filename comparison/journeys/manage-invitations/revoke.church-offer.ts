import {
  invitationRowAction,
  invite,
  openInvitations,
  revokeDialog,
} from '../_shared/people';
import { act, defineJourney, navigate } from '@/journey';

const RENATA = 'renata.alves@convidados.test';

/** Leaf `manage-invitations.revoke.church-offer`: the Administrador offer takes its Kids invitation along. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Renata's Administrador offer takes a Kids invitation too.
    openInvitations(),
    act('invite Renata to Kids as well', ({ page }) =>
      invite(page, { email: RENATA, ministry: 'Kids', roles: ['Auxiliar'] }),
    ),
    navigate(
      '/app/people/invitations?invitedAs=admin',
      'list the Administrador offers',
    ),
    act('choose Revogar for Renata’s offer', async ({ page }) => {
      await invitationRowAction(page, RENATA, 'Revogar');
      await revokeDialog(page, RENATA).waitFor();
    }),
    act('press Revogar convite', async ({ page }) => {
      await revokeDialog(page, RENATA)
        .getByRole('button', { name: 'Revogar convite' })
        .click();
      const toast = page.getByText(`Convite para ${RENATA} revogado`).first();
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    navigate(
      '/app/people/invitations?status=closed',
      'list the closed invitations',
    ),
  ],
});
