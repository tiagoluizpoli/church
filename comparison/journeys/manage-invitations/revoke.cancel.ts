import {
  invitationRowAction,
  openInvitations,
  revokeDialog,
} from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `manage-invitations.revoke.cancel`: “Cancelar” changes nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    act('choose Revogar for Diego', async ({ page }) => {
      await invitationRowAction(page, 'diego.nunes@convidados.test', 'Revogar');
      await revokeDialog(page, 'diego.nunes@convidados.test').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      const dialog = revokeDialog(page, 'diego.nunes@convidados.test');
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
