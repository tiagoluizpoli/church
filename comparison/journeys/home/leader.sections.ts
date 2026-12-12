import { defineJourney, navigate } from '@/journey';

/** Leaf `home.leader.sections`: "Servindo" and "Liderança" for a Ministry leader (Otávio). */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/app', 'open Home')],
});
