import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.add-instead`: Alice Martins is in the Church but not in Kids. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'alice.martins@igreja-semente.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    sendInvite(/Adicione-a ao ministério em vez de convidá-la/),
  ],
});
