import { chooseItem, submitWithToast, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.renamed`: Kids' Auxiliar becomes Auxiliar de sala. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Kids'),
    chooseItem('Auxiliar', 'Renomear'),
    typeIn('Auxiliar de sala'),
    submitWithToast('Salvar', 'Função renomeada'),
  ],
});
