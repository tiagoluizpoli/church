import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.already-invited`: Bruna is already invited to Kids. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'bruna.campos@convidados.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    sendInvite(/^Já convidado em /),
  ],
});
