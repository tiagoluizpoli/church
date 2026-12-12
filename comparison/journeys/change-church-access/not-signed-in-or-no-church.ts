import { SILVIA_MEMBER } from '../_shared/people';
import { defineJourney, navigate, signInAs } from '@/journey';

const ACCESS = `/app/people/${SILVIA_MEMBER}/access`;

/** Leaf `change-church-access.not-signed-in-or-no-church`: sign-in first, then the no-access page. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate(ACCESS, 'open an Acesso link signed out'),
    signInAs('no-church'),
    navigate(ACCESS, 'open it with no Church'),
  ],
});
