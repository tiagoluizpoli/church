import { findCandidate, openAddPerson, openMembers } from '../_members';
import { defineJourney } from '@/journey';

/** Leaf `add-ministry-member.no-match`: nobody outside Kids matches. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [openMembers('Kids'), openAddPerson(), findCandidate('Zzninguém')],
});
