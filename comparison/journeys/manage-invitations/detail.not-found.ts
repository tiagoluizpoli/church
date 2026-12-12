import { defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.detail.not-found`: a link to no invitation. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate(
      '/app/people/invitations/ministry/00000000-0000-4000-8000-000000000000',
      'open an invitation that does not exist',
    ),
  ],
});
