import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.already-in-ministry`: Alice Dias already serves in Kids. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'alice.dias@igreja-semente.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    sendInvite(
      'Esta pessoa já faz parte deste ministério. Altere as funções dela em Pessoas.',
    ),
  ],
});
