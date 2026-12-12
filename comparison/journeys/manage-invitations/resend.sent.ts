import { waitForOutbox } from '../_lib/scheduling';
import {
  awayFromMinuteTurn,
  invitationRowAction,
  openInvitations,
} from '../_shared/people';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `manage-invitations.resend.sent`: the expired invitation becomes Pendente again. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    act('resend Fábio’s expired invitation', async ({ page }) => {
      await invitationRowAction(page, 'fabio.lima@convidados.test', 'Reenviar');
      const toast = page.getByText(
        'E-mail do convite para fabio.lima@convidados.test na fila',
      );
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    act('open Fábio’s invitation', async (context) => {
      const { page } = context;
      // The detail shows the e-mail's delivery state: capture it once sent.
      await waitForOutbox(context);
      await page
        .getByRole('link', {
          name: 'Ver o convite para fabio.lima@convidados.test',
        })
        .click();
      await page.getByText('Último reenvio').waitFor();
    }),
  ],
});
