import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.admin.as-admin.already-pending`: Renata already has a waiting Administrador offer. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'renata.alves@convidados.test',
      as: 'Administrador',
    }),
    sendInvite(
      'Esta pessoa já tem um convite pendente de Administrador para esta igreja.',
    ),
  ],
});
