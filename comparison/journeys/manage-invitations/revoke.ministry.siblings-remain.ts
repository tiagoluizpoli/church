import { invite, openInvitations, revokeDialog } from '../_shared/people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.revoke.ministry.siblings-remain`: one of Bruna’s two invitations revoked. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Bruna's offer gets a Recepção invitation beside Kids.
    openInvitations(),
    act('invite Bruna to Recepção as well', ({ page }) =>
      invite(page, {
        email: 'bruna.campos@convidados.test',
        ministry: 'Recepção',
        roles: ['Recepcionista'],
      }),
    ),
    navigate('/app/people/invitations', 'list Convites again'),
    act('choose Revogar for Bruna’s first invitation', async ({ page }) => {
      // Bruna has two rows now: the list's order puts the Kids one first.
      await page
        .getByRole('button', {
          name: 'Ações do convite para bruna.campos@convidados.test',
        })
        .first()
        .click();
      await page.getByRole('menuitem', { name: 'Revogar' }).click();
      await revokeDialog(page, 'bruna.campos@convidados.test').waitFor();
    }),
    act('press Revogar convite', async ({ page }) => {
      await revokeDialog(page, 'bruna.campos@convidados.test')
        .getByRole('button', { name: 'Revogar convite' })
        .click();
      await page
        .getByText('Convite para bruna.campos@convidados.test revogado')
        .first()
        .hover();
    }),
  ],
});
