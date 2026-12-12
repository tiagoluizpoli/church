import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.contacts.none`: Igreja Colheita has no public contact and no Social Link. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/igreja-colheita', 'open Igreja Colheita’s page')],
});
