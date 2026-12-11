import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.header.with-area`: the Main Address gives “bairro · Cidade/UF” under the name. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/igreja-semente', 'open Igreja Semente’s page')],
});
