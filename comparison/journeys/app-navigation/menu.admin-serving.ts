import { defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.menu.admin-serving`: the menu inside a Church for a Church admin who also serves (Helena). */
export default defineJourney({
  persona: 'church-owner',
  steps: [navigate('/app', 'open Home')],
});
