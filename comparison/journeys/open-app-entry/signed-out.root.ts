import { defineJourney, navigate } from '@/journey';

/** Leaf `open-app-entry.signed-out.root`: signed out, the site address leads to sign-in. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/', 'open the site address')],
});
