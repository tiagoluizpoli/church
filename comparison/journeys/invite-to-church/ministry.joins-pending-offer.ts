import {
  fillInviteStep,
  invitationsOfMinistry,
  sendInvite,
} from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.joins-pending-offer`: Bruna’s waiting offer takes a Recepção invitation too. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open Convites for Kids', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Kids'),
    ),
    fillInviteStep('fill the invitation', {
      email: 'bruna.campos@convidados.test',
      ministry: 'Recepção',
      roles: ['Recepcionista'],
    }),
    sendInvite(/^Convite enviado para/),
    act('look at Convites for Recepção', ({ open, page }) =>
      invitationsOfMinistry(page, open, 'Recepção'),
    ),
  ],
});
