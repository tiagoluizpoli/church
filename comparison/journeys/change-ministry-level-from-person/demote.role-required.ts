import { openPerson } from '../_people';
import { chooseRowAction, confirmRefused } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.demote.role-required`: no Role ticked is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPerson('Sérgio Lacerda'),
    chooseRowAction('Intercessão', 'Tornar voluntário'),
    confirmRefused(
      'Tornar voluntário',
      'Um voluntário deste ministério precisa manter pelo menos uma função ativa.',
    ),
  ],
});
