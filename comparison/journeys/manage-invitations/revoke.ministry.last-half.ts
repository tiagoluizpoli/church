import { revokeDialog, rowAction } from '../_shared/people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.revoke.ministry.last-half`: Bruna’s only invitation, revoked by a leader, takes its offer. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app/people/invitations', 'open Convites as a Kids leader'),
    act('choose Revogar for Bruna', async ({ page }) => {
      await rowAction(page, 'bruna.campos@convidados.test', 'Revogar');
      await revokeDialog(page, 'bruna.campos@convidados.test').waitFor();
    }),
    act('press Revogar convite', async ({ page }) => {
      await revokeDialog(page, 'bruna.campos@convidados.test')
        .getByRole('button', { name: 'Revogar convite' })
        .click();
      const toast = page
        .getByText('Convite para bruna.campos@convidados.test revogado')
        .first();
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    navigate(
      '/app/people/invitations?status=closed',
      'list the closed invitations',
    ),
  ],
});
