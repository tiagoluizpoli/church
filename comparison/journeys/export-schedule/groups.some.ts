import { ministryId } from '../_lib/schedules';
import {
  ACTION_TIMEOUT_MS,
  exportDialog,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.groups.some`: Kids groups its Sundays and Wednesdays; Separar offers Grupo. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('Kids groups its Events', async (context) => {
      const templates = await context.query(
        `select t.id, t.name from event_template t join organization o on o.id = t.church_id
         where o.slug = 'igreja-semente'`,
      );
      const ids = (...names: string[]) =>
        templates
          .filter((row) => names.includes(row.name as string))
          .map((row) => row.id as string);
      await context.api({
        method: 'PUT',
        path: `/api/v1/ministries/${await ministryId(context, 'Kids')}/event-groups`,
        body: {
          groups: [
            {
              name: 'Domingos',
              templateIds: ids('Culto de Domingo', 'Santa Ceia (1º Domingo)'),
            },
            { name: 'Quartas', templateIds: ids('Culto de Quarta') },
          ],
          catchAllName: null,
        },
      });
      await openBoard(context);
    }),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      await exportDialog(page)
        .getByText('Domingos · Quartas · Outros')
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
    act('open Separar', async ({ page }) => {
      await exportDialog(page)
        .getByRole('combobox', { name: 'Separar' })
        .click({ timeout: ACTION_TIMEOUT_MS });
      await page
        .getByRole('option', { name: 'Grupo' })
        .waitFor({ timeout: ACTION_TIMEOUT_MS });
    }),
  ],
});
