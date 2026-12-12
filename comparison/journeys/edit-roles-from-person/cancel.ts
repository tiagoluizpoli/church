import { openPerson } from '../_people';
import { chooseRowAction, press, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.cancel`: Cancelar keeps the Roles; reopening starts fresh. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Kids', 'Editar funções'),
    setRole('Líder', true),
    press('Cancelar'),
    chooseRowAction('Kids', 'Editar funções', 'open Editar funções again'),
  ],
});
