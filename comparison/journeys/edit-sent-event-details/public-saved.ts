import { toastsGone } from '../_planning/helpers';
import { openSentEvent, saveDetails } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-sent-event-details.public-saved`: the first block made Público. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openSentEvent('conferencia'),
    act('tick Público on the first block', ({ page }) =>
      page.getByTestId('event-block-public-checkbox').first().click(),
    ),
    act('press Salvar detalhes', saveDetails),
    toastsGone(),
  ],
});
