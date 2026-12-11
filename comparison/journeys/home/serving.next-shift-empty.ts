import { defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.next-shift-empty`: serving with no Shift marked (Helena). */
export default defineJourney({
  persona: 'church-owner',
  steps: [navigate('/app', 'open Home')],
});
