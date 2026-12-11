import { defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.next-shift`: the Volunteer's next Shift with team, leader and countdown. */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate('/app', 'open Home')],
});
