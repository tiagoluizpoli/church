import { toastsGone } from '../_planning/helpers';
import { addTemplate, chooseMode, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.saved-new`: a first group with Culto de Domingo. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups(),
    chooseMode('Separar em grupos'),
    act('name the group', ({ page }) =>
      page.getByLabel('Nome do grupo', { exact: true }).first().fill('Domingo'),
    ),
    addTemplate('Domingo', 'Culto de Domingo'),
    pressSave('saved'),
    toastsGone(),
  ],
});
