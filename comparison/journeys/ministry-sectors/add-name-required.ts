import { openAdd, submitRefused } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-sectors.add-name-required`: an empty name is refused. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMinistry('Kids'),
    openAdd('Adicionar setor'),
    submitRefused('Adicionar', 'Informe um nome.'),
  ],
});
