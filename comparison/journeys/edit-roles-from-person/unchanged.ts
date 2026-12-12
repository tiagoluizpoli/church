import { openPerson } from '../_people';
import { chooseRowAction, confirmWithToast } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.unchanged`: saving with no change still says saved. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openPerson('Natália Viana', 'open her own page'),
    chooseRowAction('Kids', 'Editar funções'),
    confirmWithToast(
      'Salvar funções',
      'As funções de Natália Viana foram salvas.',
    ),
  ],
});
