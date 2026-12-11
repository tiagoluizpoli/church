import { defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.participation-empty`: no Shift served or scheduled (Helena). */
export default defineJourney({
  persona: 'church-owner',
  steps: [navigate('/app', 'open Home')],
});
