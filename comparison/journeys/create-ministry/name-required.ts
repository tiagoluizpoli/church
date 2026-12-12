import { openNewMinistry, pressCreateRefused, typeName } from './_dialog';
import { defineJourney, navigate } from '@/journey';

/** Leaf `create-ministry.name-required`: an empty (or blank) name is refused. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/ministries'),
    openNewMinistry(),
    typeName('   ', 'type only spaces'),
    pressCreateRefused('Informe um nome.'),
  ],
});
