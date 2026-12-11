import { defineJourney, navigate } from '@/journey';

/** Leaf `switch-church.one-church`: one Church, no "Trocar de igreja" menu. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/app', 'open Home')],
});
