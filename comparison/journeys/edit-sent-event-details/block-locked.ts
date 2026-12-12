import { toastsGone } from '../_planning/helpers';
import { openSentEvent, saveDetails } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-sent-event-details.block-locked`: a started block is locked; the title saves. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openSentEvent('oracao'),
    act('change the title', ({ page }) =>
      page.getByLabel('Título').fill('Dia de oração e jejum'),
    ),
    act('press Salvar detalhes', saveDetails),
    toastsGone(),
  ],
});
