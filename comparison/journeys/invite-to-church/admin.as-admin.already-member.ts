import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.admin.as-admin.already-member`: Alice Dias is already in the Church. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'alice.dias@igreja-semente.test',
      as: 'Administrador',
    }),
    sendInvite(
      'Esta pessoa já é membro desta igreja. Torne-a Administrador em Pessoas.',
    ),
  ],
});
