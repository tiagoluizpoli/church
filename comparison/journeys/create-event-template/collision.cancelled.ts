import { collidingTemplate } from './_collision';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.collision.cancelled`: answer one pair, cancel, ask again. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...collidingTemplate,
    act('answer the first pair', ({ page }) =>
      page
        .getByTestId('template-collision-pair')
        .first()
        .getByRole('radio', { name: 'Manter os dois' })
        .click(),
    ),
    act('cancel the question', async ({ page }) => {
      const dialog = page.getByTestId('template-collision-dialog');
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
    act('press Criar modelo again', async ({ page }) => {
      await page.getByTestId('create-template-button').click();
      await page.getByTestId('template-collision-dialog').waitFor();
    }),
  ],
});
