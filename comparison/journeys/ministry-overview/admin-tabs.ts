import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-overview.admin-tabs`: header counts and five tabs for a Church admin. */
export default defineJourney({
  persona: 'church-admin',
  steps: [openMinistry('Kids'), openMinistry('Recepção')],
});
