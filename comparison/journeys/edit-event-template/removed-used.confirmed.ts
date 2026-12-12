import { toastsGone } from '../_planning/helpers';
import { openTemplate, pressSave, removeBlock } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.removed-used.confirmed`: remove a set-up block, confirm. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Domingo'),
    removeBlock(2),
    pressSave('removal'),
    act('press Remover e salvar', async ({ page }) => {
      await page.getByTestId('confirm-block-removal-button').click();
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
      await page
        .getByTestId('template-block-removal-dialog')
        .waitFor({ state: 'detached' });
    }),
    toastsGone(),
  ],
});
