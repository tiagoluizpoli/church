import { memberAction, openMembers } from '../_members';
import { confirmRefused } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.make-volunteer-role-required`: no Role ticked is refused. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Intercessão'),
    memberAction('Sérgio Lacerda', 'Tornar voluntário'),
    confirmRefused(
      'Tornar voluntário',
      'Um voluntário deste ministério precisa manter pelo menos uma função ativa.',
    ),
  ],
});
