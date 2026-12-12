import { defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.menu.ministry-leader`: the menu inside a Church for a Ministry leader (Otávio). */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/app', 'open Home')],
});
