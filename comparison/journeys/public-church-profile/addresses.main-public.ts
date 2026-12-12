import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.addresses.main-public`: the public Main Address leads the list, with the map. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/igreja-semente', 'open Igreja Semente’s page')],
});
