import { openAdd, submitWithToast, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.added`: a leader adds the Role Coordenador to Kids. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMinistry('Kids'),
    openAdd('Adicionar função'),
    typeIn('Coordenador'),
    submitWithToast('Adicionar função', 'Função adicionada'),
  ],
});
