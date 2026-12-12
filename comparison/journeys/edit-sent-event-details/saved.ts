import { toastsGone } from '../_planning/helpers';
import { openSentEvent, saveDetails } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-sent-event-details.saved`: a new title and location. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openSentEvent('conferencia'),
    act('change the title and location', async ({ page }) => {
      await page.getByLabel('Título').fill('Conferência anual');
      await page.getByLabel('Local (opcional)').fill('Ginásio');
    }),
    act('press Salvar detalhes', saveDetails),
    toastsGone(),
  ],
});
