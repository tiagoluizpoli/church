import {
  awayFromMinuteTurn,
  fillInviteStep,
  invitationsOfMinistry,
  sendInvite,
} from '../_shared/people';
import { act, defineJourney, wait } from '@/journey';

/**
 * Leaf `invite-to-church.ministry.joins-expired-offer`: Fábio’s expired offer revives with
 * a Kids invitation. Convites stays on Estacionamento, his older invitation, which turns
 * Pendente again.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open Convites for Estacionamento', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Estacionamento'),
    ),
    fillInviteStep('fill the invitation', {
      email: 'fabio.lima@convidados.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    // The revived offer's expiry shows to the minute.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    sendInvite(/^Convite enviado para/),
    act('look at Convites for Estacionamento again', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Estacionamento'),
    ),
  ],
});
