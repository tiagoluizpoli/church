import { SILVIA_MEMBER } from '../_shared/people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `change-church-access.leader-other-member`: Sílvia serves in none of the leader’s Ministries. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate(
      `/app/people/${SILVIA_MEMBER}/access`,
      'open Sílvia’s Acesso link',
    ),
  ],
});
