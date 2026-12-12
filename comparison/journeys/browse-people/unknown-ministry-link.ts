import { peopleListed } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.unknown-ministry-link`: a well-formed but unknown Ministry id. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate(
      '/app/people?ministryId=00000000-0000-4000-8000-000000000000',
      'open a link with an unknown Ministry',
    ),
    // Since modules-baseline bf27cadb8 the unknown filter is dropped: the whole list shows.
    act('see the list', ({ page }) => peopleListed(page)),
  ],
});
