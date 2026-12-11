import { defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.agenda-empty`: no Shift after the next one's day (Rafael). */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate('/app', 'open Home')],
});
