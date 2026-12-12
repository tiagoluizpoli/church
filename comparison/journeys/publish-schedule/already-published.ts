import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `publish-schedule.already-published`: no "Publicar escala" or "Sugerir escalas" once published. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
  ],
});
