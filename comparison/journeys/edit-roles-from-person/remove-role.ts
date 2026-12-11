import { openPerson } from '../_people';
import { chooseRowAction, confirmWithToast, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.remove-role`: a leader drops a Role from a Volunteer. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openPerson('Patrícia Cardoso'),
    chooseRowAction('Kids', 'Editar funções'),
    setRole('Líder', false),
    confirmWithToast(
      'Salvar funções',
      'As funções de Patrícia Cardoso foram salvas.',
    ),
  ],
});
