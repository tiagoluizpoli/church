import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.programme.none`: Igreja Colheita has no public time block in a template. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/igreja-colheita', 'open Igreja Colheita’s page')],
});
