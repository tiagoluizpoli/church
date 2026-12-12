import {
  api,
  createTemplate,
  perSide,
  saveGroups,
  templateId,
} from '../_planning/helpers';
import { openEventGroups } from './_open';
import { act, defineJourney } from '@/journey';

const ensaio = perSide<string>();

/**
 * Leaf `event-groups.stale-after-template-delete`: "Ensaio" is grouped, the
 * tab is opened, Ensaio is deleted on Modelos de evento, and the tab is
 * opened again from the app (its groups still cached). Since #1607 the
 * refresh drops Ensaio and Sábado shows empty, with nothing unsaved.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups(async (context, kids) => {
      await createTemplate(context, {
        name: 'Ensaio',
        weekdays: [6],
        blocks: [{ label: 'Ensaio', startTime: '15:00', endTime: '16:00' }],
      });
      ensaio.set(context.side, await templateId(context, 'Ensaio'));
      await saveGroups(context, kids, [
        { name: 'Sábado', templates: ['Ensaio'] },
      ]);
    }),
    act('go to Modelos de evento and delete Ensaio', async (context) => {
      await context.page
        .getByRole('link', { name: 'Modelos de evento' })
        .first()
        .click();
      await context.page.waitForURL(
        (url) => url.pathname === '/app/event-templates',
      );
      await api(
        context,
        'DELETE',
        `/api/v1/admin/event-templates/${ensaio.get(context.side)}`,
      );
    }),
    act('come back to the tab', async ({ page }) => {
      await page.goBack();
      await page.waitForURL((url) => url.pathname.endsWith('/event-groups'));
      await page
        .getByRole('group', { name: 'Sábado' })
        .getByText('Nenhum modelo neste grupo ainda.')
        .waitFor();
    }),
  ],
});
