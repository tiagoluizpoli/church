import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `usual-setup.cannot-open`: a Volunteer opens Kids' Configuração padrão link. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/usual-setup`,
      "open Kids' usual setup link",
    ),
  ],
});
