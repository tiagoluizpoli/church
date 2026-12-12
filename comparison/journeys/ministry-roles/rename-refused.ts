import { chooseItem, submitRefused, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.rename-refused`: a taken name, then an empty one. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMinistry('Kids'),
    chooseItem('Auxiliar', 'Renomear'),
    typeIn('Líder'),
    submitRefused(
      'Salvar',
      /Outra função ativa deste ministério já tem este nome/,
    ),
    typeIn('', 'clear the name'),
    submitRefused('Salvar', 'Informe um nome.', 'press Salvar again'),
  ],
});
