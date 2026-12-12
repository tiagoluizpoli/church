import { tickRole } from '../_add-dialog';
import {
  addNamedAndWaitWindow,
  openAddPerson,
  openMembers,
  pickCandidate,
} from '../_members';
import { defineJourney } from '@/journey';

/** Leaf `add-ministry-member.leader.added`: a leader adds a Volunteer with a Role. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    pickCandidate('Alice Martins'),
    tickRole('Auxiliar'),
    addNamedAndWaitWindow('Alice Martins'),
  ],
});
