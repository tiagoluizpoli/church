import { openInvitations, revoke } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `manage-invitations.list.admin-empty`: nothing waiting (setup revokes the four offers). */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openInvitations(),
    act('revoke every waiting invitation', async ({ page }) => {
      for (const email of [
        'bruna.campos@convidados.test',
        'diego.nunes@convidados.test',
        'fabio.lima@convidados.test',
        'renata.alves@convidados.test',
      ]) {
        await revoke(page, email, false);
      }
    }),
  ],
});
