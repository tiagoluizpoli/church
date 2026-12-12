import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.addresses.none`: Igreja Colheita has no public address. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/igreja-colheita', 'open Igreja Colheita’s page')],
});
