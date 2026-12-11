import { defineJourney, navigate } from '@/journey';

/** Leaf `recover-password.signed-in.forgot`: signed in, "Esqueceu a senha?" still opens. */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/forgot-password')],
});
