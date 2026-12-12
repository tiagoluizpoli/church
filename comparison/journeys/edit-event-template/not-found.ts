import { shown } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.not-found`: a template address that does not exist. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open a missing template', async ({ open, page }) => {
      await open('/app/event-templates/00000000-0000-4000-8000-000000000000');
      await shown(
        page,
        'Este modelo de evento não existe ou não está mais disponível.',
      );
    }),
  ],
});
