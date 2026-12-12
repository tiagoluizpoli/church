import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.suggest.published`: a published Schedule has no "Sugerir escalas". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
  ],
});
