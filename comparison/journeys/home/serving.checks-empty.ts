import { defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.checks-empty`: no availability request open (Natália). */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [navigate('/app', 'open Home')],
});
