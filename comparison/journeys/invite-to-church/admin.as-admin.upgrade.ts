import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.admin.as-admin.upgrade`: Bruna’s waiting Kids offer now also grants Administrador. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'bruna.campos@convidados.test',
      as: 'Administrador',
    }),
    sendInvite(/agora inclui acesso de Administrador/),
  ],
});
