import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.full`: a full Role shows its count and no "Adicionar". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act('focus a full Auxiliar place', ({ page }) =>
      page
        .getByRole('button', {
          name: 'Mostrar primeiro os voluntários para Auxiliar',
        })
        .first()
        .click(),
    ),
  ],
});
