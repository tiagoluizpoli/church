import { defineJourney, navigate } from '@/journey';

/** Leaf `home.admin.serving`: a ChurchAdmin who serves (Helena): Servindo, Liderança and Igreja. */
export default defineJourney({
  persona: 'church-owner',
  steps: [navigate('/app', 'open Home')],
});
