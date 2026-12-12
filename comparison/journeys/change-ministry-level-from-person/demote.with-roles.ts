import { openPerson } from '../_people';
import { chooseRowAction, confirmWithToast, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.demote.with-roles`: a role-less leader gets Roles. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Sérgio Lacerda'),
    chooseRowAction('Intercessão', 'Tornar voluntário'),
    setRole('Intercessor', true),
    confirmWithToast(
      'Tornar voluntário',
      'Sérgio Lacerda agora é voluntário em Intercessão.',
    ),
  ],
});
