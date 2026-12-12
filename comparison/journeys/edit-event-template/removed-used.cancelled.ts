import { openTemplate, pressSave, removeBlock } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.removed-used.cancelled`: back out of the removal question. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Domingo'),
    removeBlock(2),
    pressSave('removal'),
    act('back out', async ({ page }) => {
      const dialog = page.getByTestId('template-block-removal-dialog');
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
