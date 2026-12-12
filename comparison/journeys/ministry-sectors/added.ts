import { openAdd, submitWithToast, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-sectors.added`: Recepção gets its first Sector. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção'),
    openAdd('Adicionar setor'),
    typeIn('Entrada'),
    submitWithToast('Adicionar', 'Setor adicionado'),
  ],
});
