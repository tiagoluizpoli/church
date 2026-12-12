import { memberAction, openMembers } from '../_members';
import { confirmWithToast, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.make-volunteer-with-roles`: Roles are asked in place. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Intercessão'),
    memberAction('Sérgio Lacerda', 'Tornar voluntário'),
    setRole('Intercessor', true),
    confirmWithToast(
      'Tornar voluntário',
      'Sérgio Lacerda agora é voluntário em Intercessão.',
    ),
  ],
});
