import { defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.list.unknown-ministry-link`: a well-formed but unknown Ministry id. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate(
      '/app/people/invitations?ministryId=00000000-0000-4000-8000-000000000000',
      'open Convites for an unknown Ministry',
    ),
  ],
});
