import { invitationRowAction, openInvitations } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `manage-invitations.resend.cooldown`: a second resend within a minute is refused. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openInvitations(),
    act('resend Bruna’s invitation', async ({ page }) => {
      await invitationRowAction(
        page,
        'bruna.campos@convidados.test',
        'Reenviar',
      );
      const toast = page.getByText(
        'E-mail do convite para bruna.campos@convidados.test na fila',
      );
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    act('resend it again', async ({ page }) => {
      await invitationRowAction(
        page,
        'bruna.campos@convidados.test',
        'Reenviar',
      );
      const refused = page
        .getByText('Aguarde um minuto antes de reenviar.')
        .first();
      await refused.waitFor();
      await refused.hover();
    }),
  ],
});
