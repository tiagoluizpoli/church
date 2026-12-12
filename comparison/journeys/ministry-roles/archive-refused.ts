import { chooseItem, submitRefused } from '../_catalog';
import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-roles.archive-refused`: Kids' Auxiliar is in upcoming Schedules. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openMinistry('Kids'),
    chooseItem('Auxiliar', 'Arquivar'),
    submitRefused(
      'Arquivar função',
      'Esta função ainda está em uso. Altere estes itens primeiro:',
    ),
  ],
});
