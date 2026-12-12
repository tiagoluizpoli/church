import {
  invitationRowAction,
  invitationsOfMinistry,
  invite,
  revokeDialog,
} from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `manage-invitations.revoke.ministry.siblings-remain`: one of Bruna’s two invitations revoked. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Bruna's offer gets a Recepção invitation beside Kids.
    act('open Convites for Kids', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Kids'),
    ),
    act('invite Bruna to Recepção as well', ({ page }) =>
      invite(page, {
        email: 'bruna.campos@convidados.test',
        ministry: 'Recepção',
        roles: ['Recepcionista'],
      }),
    ),
    act('list Kids invitations again', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Kids'),
    ),
    act('choose Revogar for Bruna’s Kids invitation', async ({ page }) => {
      await invitationRowAction(
        page,
        'bruna.campos@convidados.test',
        'Revogar',
      );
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
    act('list Recepção invitations', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Recepção'),
    ),
  ],
});
