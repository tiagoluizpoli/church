import { openPerson } from '../_people';
import { chooseRowAction, confirmRefused, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.blocked-by-assignments`: Rafael is scheduled as Auxiliar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPerson('Rafael Moura'),
    chooseRowAction('Kids', 'Editar funções'),
    setRole('Líder', true),
    setRole('Auxiliar', false),
    confirmRefused(
      'Salvar funções',
      'Escalas futuras precisam de uma função que você removeu',
    ),
  ],
});
