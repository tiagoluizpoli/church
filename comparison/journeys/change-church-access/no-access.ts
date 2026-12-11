import { SILVIA_MEMBER } from '../_shared/people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `change-church-access.no-access`: a Volunteer is refused. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(`/app/people/${SILVIA_MEMBER}/access`, 'open an Acesso link'),
  ],
});
