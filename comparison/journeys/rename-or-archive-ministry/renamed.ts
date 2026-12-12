import { openMinistry } from '../_people';
import { saveName, typeMinistryName } from './_settings';
import { defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.renamed`: Recepção becomes Boas-vindas. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção', 'Configurações'),
    typeMinistryName('Boas-vindas'),
    saveName({ toast: 'Ministério renomeado' }),
  ],
});
