import { chooseItem, submitRefused, typeIn } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-sectors.rename-refused`: a taken name, then an empty one. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openMinistry('Kids'),
    chooseItem('Maternal', 'Renomear'),
    typeIn('Kids'),
    submitRefused(
      'Salvar',
      /Outro setor ativo deste ministério já tem este nome/,
    ),
    typeIn('', 'clear the name'),
    submitRefused('Salvar', 'Informe um nome.', 'press Salvar again'),
  ],
});
