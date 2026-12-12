import { memberAction, openMembers } from '../_members';
import { confirmWithToast } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.make-volunteer`: a leader with Roles becomes a Volunteer. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openMembers('Kids'),
    memberAction('Otávio Guimarães', 'Tornar voluntário'),
    confirmWithToast(
      'Tornar voluntário',
      'Otávio Guimarães agora é voluntário em Kids.',
    ),
  ],
});
