import {
  addAndWaitWindow,
  openAddDialog,
  pickMinistry,
  tickRole,
} from '../_add-dialog';
import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.admin.volunteer`: added as a Volunteer with a Role. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Projeção'),
    tickRole('Operador de Projeção'),
    addAndWaitWindow(),
  ],
});
