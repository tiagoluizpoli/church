import { openMinistry } from '../_people';
import { saveName, typeMinistryName } from './_settings';
import { defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.name-in-use`: Kids is taken. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openMinistry('Recepção', 'Configurações'),
    typeMinistryName('Kids'),
    saveName({
      error:
        'Outro ministério ativo desta igreja já tem este nome. Escolha outro nome.',
    }),
  ],
});
