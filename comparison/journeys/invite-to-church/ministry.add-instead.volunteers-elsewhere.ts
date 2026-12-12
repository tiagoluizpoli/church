import {
  awayFromMinuteTurn,
  fillInviteStep,
  openInvitations,
  sendInvite,
} from '../_shared/people';
import { defineJourney, wait } from '@/journey';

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
    // The new row's expiry shows to the minute.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    sendInvite('Convite enviado para vitoria.ribeiro@igreja-colheita.test'),
  ],
});
