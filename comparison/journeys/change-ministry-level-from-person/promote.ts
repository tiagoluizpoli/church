import { openPerson } from '../_people';
import { chooseRowAction, confirmWithToast } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.promote`: a Volunteer becomes leader. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Kids', 'Tornar líder'),
    confirmWithToast('Tornar líder', 'Beatriz Ferreira agora é líder de Kids.'),
  ],
});
