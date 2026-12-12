import { toastsGone } from '../_planning/helpers';
import { saveEvent } from '../add-event/_new';
import { openDraftEvent } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-event.block-removed`: remove the second block and save. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDraftEvent('Retiro de jovens'),
    act('press Remover horário 2', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover horário 2' }).click();
      await page
        .locator('#event-block-2-label-input')
        .waitFor({ state: 'detached' });
    }),
    act('press Salvar evento', saveEvent),
    toastsGone(),
  ],
});
