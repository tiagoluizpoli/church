import { defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-access.member.refused`: a Volunteer is refused, no menu entry. */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate('/app/church-identity', 'open Identidade da igreja')],
});
