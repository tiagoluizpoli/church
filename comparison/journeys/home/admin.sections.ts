import { defineJourney, navigate } from '@/journey';

/** Leaf `home.admin.sections`: a ChurchAdmin who serves nowhere (Sílvia): notifications line, Liderança and Igreja. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/app', 'open Home')],
});
