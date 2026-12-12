import { openMinistry } from '../_people';
import { saveName, typeMinistryName } from './_settings';
import { defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.name-required`: an empty name is refused. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção', 'Configurações'),
    typeMinistryName('', 'clear the name'),
    saveName({ error: 'Informe um nome.' }),
  ],
});
