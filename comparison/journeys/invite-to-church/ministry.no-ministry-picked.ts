import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.no-ministry-picked`: no Ministry picked. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'joana.melo@convidados.test',
    }),
    sendInvite('Escolha um ministério.'),
  ],
});
