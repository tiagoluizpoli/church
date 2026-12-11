import { defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.menu.admin-not-serving`: the menu inside a Church for a Church admin who serves nowhere (Sílvia). */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/app', 'open Home')],
});
