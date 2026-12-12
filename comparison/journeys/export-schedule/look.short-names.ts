import { choose, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.look.short-names`: Rafael's name grows a middle
 * name, which "Nome e sobrenome" drops.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('Rafael adds a middle name', async (context) => {
      await context.signIn('volunteer');
      await context.api({
        method: 'POST',
        path: '/api/auth/update-user',
        body: { name: 'Rafael Augusto Moura' },
      });
      await context.signIn('leader');
      await openBoard(context);
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Nome e sobrenome', ({ page }) =>
      choose(page, 'Nomes', 'Nome e sobrenome'),
    ),
  ],
});
