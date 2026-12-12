import {
  addAndWaitWindow,
  chooseLeader,
  openAddDialog,
  pickMinistry,
} from '../_add-dialog';
import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.admin.leader`: added as leader, no Role. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Intercessão'),
    chooseLeader(),
    addAndWaitWindow(),
  ],
});
