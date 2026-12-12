import { addTemplate, chooseMode, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `event-groups.name-required`: a group with no name is not saved. The group
 * holds a template: a split with every group empty saves as one list, unchecked.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups(),
    chooseMode('Separar em grupos'),
    addTemplate('Novo grupo', 'Culto de Domingo'),
    act('clear the group name', ({ page }) =>
      page.getByLabel('Nome do grupo', { exact: true }).first().fill(''),
    ),
    pressSave('error'),
  ],
});
