import { chooseItem, submitWithToast } from '../_catalog';
import { createSector, openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-sectors.archived`: an unused Sector leaves the list. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('add the Sector Entrada to Recepção', async ({ api }) => {
      await createSector(api, 'Recepção', 'Entrada');
    }),
    openMinistry('Recepção'),
    chooseItem('Entrada', 'Arquivar'),
    submitWithToast('Arquivar', 'Setor arquivado'),
  ],
});
