import { chooseMode, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.name-required`: a group with no name is not saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups(),
    chooseMode('Separar em grupos'),
    act('clear the group name', ({ page }) =>
      page.getByLabel('Nome do grupo', { exact: true }).first().fill(''),
    ),
    pressSave('error'),
  ],
});
