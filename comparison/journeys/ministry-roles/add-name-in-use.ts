import { openAdd, submitRefused, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.add-name-in-use`: Kids already has Auxiliar. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openMinistry('Kids'),
    openAdd('Adicionar função'),
    typeIn('Auxiliar'),
    submitRefused(
      'Adicionar função',
      'Outra função ativa deste ministério já tem este nome. Escolha outro nome.',
    ),
  ],
});
