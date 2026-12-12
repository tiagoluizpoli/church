import { chooseItem, submitWithToast, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-sectors.renamed`: Maternal becomes Berçário, after the history warning. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Kids'),
    chooseItem('Maternal', 'Renomear'),
    typeIn('Berçário'),
    submitWithToast('Salvar', 'Setor renomeado'),
  ],
});
