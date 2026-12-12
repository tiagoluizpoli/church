import { deleteAllTemplates } from '../_planning/helpers';
import { chooseMode, openEventGroups } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `event-groups.no-templates`: groups with no template to add. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context) => deleteAllTemplates(context)),
    chooseMode('Separar em grupos'),
  ],
});
