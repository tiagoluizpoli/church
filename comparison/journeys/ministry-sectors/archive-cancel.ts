import { cancelDialog, chooseItem } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-sectors.archive-cancel`: Cancelar keeps the Sector. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMinistry('Kids'),
    chooseItem('Maternal', 'Arquivar'),
    cancelDialog(),
  ],
});
