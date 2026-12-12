import { openPerson } from '../_people';
import { chooseRowAction, press } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.cancel`: Cancelar changes nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Kids', 'Remover do ministério'),
    press('Cancelar'),
  ],
});
