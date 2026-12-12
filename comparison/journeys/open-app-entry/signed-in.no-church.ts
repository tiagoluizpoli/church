import { defineJourney, navigate } from '@/journey';

/** Leaf `open-app-entry.signed-in.no-church`: a person with no Church lands on "Sem acesso à Igreja". */
export default defineJourney({
  persona: 'no-church',
  steps: [
    navigate('/app', 'open the app'),
    navigate('/', 'open the site address'),
  ],
});
