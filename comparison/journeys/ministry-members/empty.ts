import { openMembers } from '../_members';
import { defineJourney } from '@/journey';

/** Leaf `ministry-members.empty`: nobody is in Recepção yet. */
export default defineJourney({
  persona: 'church-admin',
  steps: [openMembers('Recepção')],
});
