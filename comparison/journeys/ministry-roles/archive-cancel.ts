import { cancelDialog, chooseItem } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.archive-cancel`: Cancelar keeps the Role. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Kids'),
    chooseItem('Líder', 'Arquivar'),
    cancelDialog(),
  ],
});
