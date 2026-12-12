import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.filtered-empty`: a filter that leaves no date, then "Limpar filtros". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
    act('search for an Event that does not exist', async ({ page }) => {
      await page.getByRole('textbox', { name: 'Buscar eventos' }).fill('xyz');
      await page
        .getByText('Nenhuma data corresponde a estes filtros')
        .waitFor();
    }),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).last().click();
      await page
        .getByText('Nenhuma data corresponde a estes filtros')
        .waitFor({ state: 'detached' });
    }),
  ],
});
