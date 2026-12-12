import { openAdd, submitRefused, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-sectors.add-name-in-use`: Kids already has Maternal. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Kids'),
    openAdd('Adicionar setor'),
    typeIn('Maternal'),
    submitRefused(
      'Adicionar',
      'Outro setor ativo deste ministério já tem este nome. Escolha outro nome.',
    ),
  ],
});
