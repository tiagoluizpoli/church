import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-operational.no-sectors`: Recepção has no Sector yet. */
export default defineJourney({
  persona: 'church-admin',
  steps: [openMinistry('Recepção')],
});
