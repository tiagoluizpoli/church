import { openDraftEvent } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-event.cancelled`: change the title, then Cancelar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDraftEvent('Vigília'),
    act('change the title', ({ page }) =>
      page.getByLabel('Título').fill('Vigília de sexta'),
    ),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Cancelar' })
        .or(page.getByRole('button', { name: 'Cancelar' }))
        .first()
        .click();
      await page.waitForURL((url) => !url.pathname.includes('/events/'));
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
  ],
});
