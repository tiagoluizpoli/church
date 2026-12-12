import { moveFirstEventLater, openBoard } from '../_schedules';
import { act, defineJourney, navigate, signInAs } from '@/journey';

/** Leaf `send-schedule-updates.admin-move`: a ChurchAdmin moves a published Event; its people count as changes. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("move the published Cycle's first Event an hour later", (ctx) =>
      moveFirstEventLater(ctx, 'published'),
    ),
    signInAs('leader'),
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    navigate('/app/schedules', 'open Escalas'),
  ],
});
