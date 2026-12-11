import { openPerson } from '../_people';
import { chooseRowAction, confirmWithToast } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.demote`: a leader with Roles becomes a Volunteer. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Otávio Guimarães'),
    chooseRowAction('Kids', 'Tornar voluntário'),
    confirmWithToast(
      'Tornar voluntário',
      'Otávio Guimarães agora é voluntário em Kids.',
    ),
  ],
});
