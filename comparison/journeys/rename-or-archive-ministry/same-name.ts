import { openMinistry } from '../_people';
import { saveName } from './_settings';
import { defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.same-name`: Salvar with the same name still says renamed. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção', 'Configurações'),
    saveName({ toast: 'Ministério renomeado' }),
  ],
});
