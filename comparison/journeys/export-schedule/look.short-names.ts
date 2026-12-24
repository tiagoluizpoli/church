import { choose, openBoard, openExport } from './_export';
import { setUserName } from '@/app-calls';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `export-schedule.look.short-names`: Rafael's name grows a middle
 * name, which "Nome e sobrenome" drops.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('Rafael adds a middle name', async (context) => {
      await setUserName(context, {
        email: 'rafael.moura@igreja-semente.test',
        name: 'Rafael Augusto Moura',
      });
      await openBoard(context);
      // The board itself shows the new name, or the export compares nothing.
      await context.page.getByText('Rafael Augusto Moura').first().waitFor();
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Nome e sobrenome', ({ page }) =>
      choose(page, 'Nomes', 'Nome e sobrenome'),
    ),
  ],
});
