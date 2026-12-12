import { openMembers } from '../_members';
import { defineJourney } from '@/journey';

/** Leaf `ministry-members.list`: Kids' members, the leader's own row saying "você". */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [openMembers('Kids')],
});
