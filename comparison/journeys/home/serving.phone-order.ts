import { defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.phone-order`: on a phone the cards stack in attention order. */
export default defineJourney({
  persona: 'volunteer',
  viewport: 'phone',
  steps: [navigate('/app', 'open Home')],
});
