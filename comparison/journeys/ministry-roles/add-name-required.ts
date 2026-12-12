import { openAdd, submitRefused } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.add-name-required`: an empty name is refused. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Kids'),
    openAdd('Adicionar função'),
    submitRefused('Adicionar função', 'Informe um nome.'),
  ],
});
