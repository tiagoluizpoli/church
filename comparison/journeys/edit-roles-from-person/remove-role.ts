import { openPerson } from '../_people';
import { chooseRowAction, confirmWithToast, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.remove-role`: a leader drops a Role nothing upcoming needs. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openPerson('Beatriz Ferreira'),
    // Setup: Beatriz serves as Auxiliar; give her Líder, which no Assignment of hers uses.
    chooseRowAction('Kids', 'Editar funções'),
    setRole('Líder', true),
    confirmWithToast(
      'Salvar funções',
      'As funções de Beatriz Ferreira foram salvas.',
    ),
    chooseRowAction('Kids', 'Editar funções', 'open Editar funções again'),
    setRole('Líder', false),
    {
      ...confirmWithToast(
        'Salvar funções',
        'As funções de Beatriz Ferreira foram salvas.',
      ),
      name: 'press Salvar funções again',
    },
  ],
});
