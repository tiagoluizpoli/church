import { deleteAllTemplates, shown } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

/** Leaf `event-templates-list.empty`: every template deleted. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('delete every template', (context) => deleteAllTemplates(context)),
    act('open Event templates', async ({ open, page }) => {
      await open('/app/event-templates');
      await shown(page, 'Nenhum modelo de evento ainda.');
    }),
  ],
});
