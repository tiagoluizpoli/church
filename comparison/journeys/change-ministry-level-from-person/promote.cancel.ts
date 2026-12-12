import { openPerson } from '../_people';
import { chooseRowAction, press } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.promote.cancel`: Cancelar changes nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Kids', 'Tornar líder'),
    press('Cancelar'),
  ],
});
