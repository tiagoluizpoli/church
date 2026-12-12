import {
  addAndWaitWindow,
  openAddDialog,
  pickMinistry,
  tickRole,
} from '../_add-dialog';
import { addMember, openPerson, shownMemberId } from '../_people';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `add-to-ministry-from-person.leader.volunteer`: a leader adds to another Ministry they lead. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Natália leads Kids only; make her lead Projeção too.
    openPerson('Natália Viana'),
    act('make her a leader of Projeção', ({ api, page }) =>
      addMember(api, {
        memberId: shownMemberId(page),
        ministry: 'Projeção',
        level: 'leader',
      }),
    ),
    signInAs('ministry-admin'),
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Projeção'),
    tickRole('Operador de Projeção'),
    addAndWaitWindow(),
  ],
});
