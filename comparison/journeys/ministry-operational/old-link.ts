import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-operational.old-link`: old Setores and Funções links open Estrutura. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/sectors`,
      'open an old Setores link',
    ),
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/roles`,
      'open an old Funções link',
    ),
  ],
});
