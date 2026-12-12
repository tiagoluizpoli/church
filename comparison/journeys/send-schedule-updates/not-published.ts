import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `send-schedule-updates.not-published`: an unpublished Schedule has no "Enviar atualizações". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the asking board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
  ],
});
