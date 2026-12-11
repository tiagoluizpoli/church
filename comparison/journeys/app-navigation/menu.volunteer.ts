import { defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.menu.volunteer`: the menu inside a Church for a Volunteer (Rafael). */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate('/app', 'open Home')],
});
