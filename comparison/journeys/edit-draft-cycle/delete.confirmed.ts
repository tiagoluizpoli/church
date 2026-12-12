import { toastsGone } from '../_planning/helpers';
import { deleteDraft } from './_draft';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-cycle.delete.confirmed`: the Draft and its Events are deleted. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...deleteDraft(),
    act('press Excluir ciclo', async ({ page }) => {
      await page.getByTestId('confirm-cycle-delete-button').click();
      await page.waitForURL((url) => url.pathname === '/app/cycles');
      await page.getByRole('link', { name: /^Ver / }).first().waitFor();
    }),
    toastsGone(),
  ],
});
