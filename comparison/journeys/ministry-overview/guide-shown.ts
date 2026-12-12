import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-overview.guide-shown`: Recepção has no Sector; the guide shows on every tab. */
export default defineJourney({
  persona: 'church-admin',
  steps: [openMinistry('Recepção'), openMinistry('Recepção', 'Membros')],
});
