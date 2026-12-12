import { findCandidate, openAddPerson, openMembers } from '../_members';
import { defineJourney } from '@/journey';

/** Leaf `add-ministry-member.volunteers-elsewhere`: Vitória Ribeiro is greyed out. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    findCandidate('Vitória Ribeiro'),
  ],
});
