import { createTemplate, toastsGone } from '../_planning/helpers';
import { openTemplate, pressSave, removeBlock } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.removed-unused`: a block no Ministry set up is removed at once. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('create a two-block Saturday template', async (context) => {
      await createTemplate(context, {
        name: 'Vigília de sábado',
        weekdays: [6],
        blocks: [
          { label: 'Louvor', startTime: '22:00', endTime: '22:30' },
          { label: 'Oração', startTime: '22:30', endTime: '23:00' },
        ],
      });
    }),
    ...openTemplate('Vigília de sábado'),
    removeBlock(1),
    pressSave('list'),
    toastsGone(),
  ],
});
