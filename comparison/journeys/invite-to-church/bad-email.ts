import { fillInviteStep, openPeople, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.bad-email`: a broken e-mail and no Ministry are flagged together. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPeople(),
    fillInviteStep('type a broken e-mail', { email: 'maria@' }),
    sendInvite('Informe um e-mail válido.'),
  ],
});
