import { defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.menu.member`: the menu inside a Church for a plain Church Member (Vitória). */
export default defineJourney({
  persona: 'member',
  steps: [navigate('/app', 'open Home')],
});
