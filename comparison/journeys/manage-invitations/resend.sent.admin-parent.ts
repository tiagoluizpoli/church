import { waitForOutbox } from '../_lib/scheduling';
import {
  awayFromMinuteTurn,
  invitationRowAction,
  invite,
  openInvitations,
} from '../_shared/people';
import { act, defineJourney, signInAs, wait } from '@/journey';

/** Leaf `manage-invitations.resend.sent.admin-parent`: a leader resends a Kids invitation on an Administrador offer. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Renata's Administrador offer takes a Kids invitation too.
    openInvitations(),
    act('invite Renata to Kids as well', ({ page }) =>
      invite(page, {
        email: 'renata.alves@convidados.test',
        ministry: 'Kids',
        roles: ['Auxiliar'],
      }),
    ),
    signInAs('leader'),
    openInvitations('open Convites as the leader'),
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    act('resend Renata’s Kids invitation', async ({ page }) => {
      await invitationRowAction(
        page,
        'renata.alves@convidados.test',
        'Reenviar',
      );
      const toast = page.getByText(
        'E-mail do convite para renata.alves@convidados.test na fila',
      );
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    act('open Renata’s invitation', async (context) => {
      const { page } = context;
      // The detail shows the e-mail's delivery state: capture it once sent.
      await waitForOutbox(context);
      await page
        .getByRole('link', {
          name: 'Ver o convite para renata.alves@convidados.test',
        })
        .click();
      await page.getByText('Último reenvio').waitFor();
    }),
  ],
});
