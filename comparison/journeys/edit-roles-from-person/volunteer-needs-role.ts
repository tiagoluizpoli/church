import { openPerson } from '../_people';
import { chooseRowAction, confirmRefused, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.volunteer-needs-role`: a Volunteer keeps at least one Role. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Kids', 'Editar funções'),
    setRole('Auxiliar', false),
    confirmRefused(
      'Salvar funções',
      'Um voluntário deste ministério precisa manter pelo menos uma função.',
    ),
  ],
});
