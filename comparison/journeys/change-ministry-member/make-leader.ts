import { memberAction, openMembers } from '../_members';
import { confirmWithToast } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.make-leader`: a Volunteer becomes leader after confirming. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    memberAction('Beatriz Ferreira', 'Tornar líder'),
    confirmWithToast('Tornar líder', 'Beatriz Ferreira agora é líder de Kids.'),
  ],
});
