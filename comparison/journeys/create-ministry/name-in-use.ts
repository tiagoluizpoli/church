import { openNewMinistry, pressCreateRefused, typeName } from './_dialog';
import { defineJourney, navigate } from '@/journey';

/** Leaf `create-ministry.name-in-use`: "kids" is taken, ignoring case. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/ministries'),
    openNewMinistry(),
    typeName('kids'),
    pressCreateRefused(
      'Outro ministério ativo desta igreja já tem este nome. Escolha outro nome.',
    ),
  ],
});
