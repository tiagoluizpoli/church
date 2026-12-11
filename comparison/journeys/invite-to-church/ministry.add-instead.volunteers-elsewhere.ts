import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.add-instead.volunteers-elsewhere`: Vitória volunteers in Igreja Colheita. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'vitoria.ribeiro@igreja-colheita.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    sendInvite(/Adicione-a ao ministério em vez de convidá-la/),
  ],
});
