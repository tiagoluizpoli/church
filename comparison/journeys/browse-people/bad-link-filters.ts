import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.bad-link-filters`: malformed filters are dropped. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate(
      '/app/people?ministryId=not-an-id',
      'open a link with a bad Ministry',
    ),
    navigate('/app/people?access=nobody', 'open a link with an unknown access'),
    navigate(
      `/app/people?search=${'a'.repeat(300)}`,
      'open a link with a too-long search',
    ),
  ],
});
