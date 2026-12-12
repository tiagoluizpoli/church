import { newEventOn } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.invalid.duplicate-labels`: two blocks named "Culto". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('draft'),
    act('fill the title and add a block', async ({ page }) => {
      await page.getByLabel('Título').fill('Retiro');
      await page.getByRole('button', { name: 'Adicionar horário' }).click();
    }),
    act('give both blocks the same label', async ({ page }) => {
      await page.locator('#event-block-1-label-input').fill('Culto');
      await page.locator('#event-block-2-label-input').fill('Culto');
    }),
  ],
});
