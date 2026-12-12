import { chooseItem, submitWithToast } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.archived`: Recepcionista is used by nothing upcoming. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção'),
    chooseItem('Recepcionista', 'Arquivar'),
    submitWithToast('Arquivar função', 'Função arquivada'),
  ],
});
