import { chooseLeader } from '../_add-dialog';
import {
  addNamedAndWaitWindow,
  openAddPerson,
  openMembers,
  pickCandidate,
} from '../_members';
import { defineJourney } from '@/journey';

/** Leaf `add-ministry-member.admin.as-leader`: added as a leader, with no Role. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    pickCandidate('Alice Martins'),
    chooseLeader(),
    addNamedAndWaitWindow('Alice Martins'),
  ],
});
