import { openPerson } from '../_people';
import { chooseRowAction, confirmRefused } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.blocked`: Rafael is still scheduled in Kids. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openPerson('Rafael Moura'),
    chooseRowAction('Kids', 'Remover do ministério'),
    confirmRefused(
      'Remover',
      'Escalas futuras ainda precisam de Rafael Moura neste ministério',
    ),
  ],
});
