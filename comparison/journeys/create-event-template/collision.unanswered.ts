import { collidingTemplate } from './_collision';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.collision.unanswered`: one pair answered, the rest not. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...collidingTemplate,
    act('answer the first pair only', ({ page }) =>
      page
        .getByTestId('template-collision-pair')
        .first()
        .getByRole('radio', { name: 'Manter os dois' })
        .click(),
    ),
  ],
});
