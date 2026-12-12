import { saveGroups, toastsGone } from '../_planning/helpers';
import { addTemplate, GROUPS, openEventGroups, pressSave } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `event-groups.template-moves`: Culto de Domingo moved from Domingo to Semana. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    addTemplate('Semana', /^Culto de Domingo/),
    pressSave('saved'),
    toastsGone(),
  ],
});
