import { SEED_MEMBER } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `view-person.leader.out-of-scope`: a Kids leader opens someone from Intercessão. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate(
      `/app/people/${SEED_MEMBER.aliceMartins}`,
      "open Alice Martins's link",
    ),
  ],
});
