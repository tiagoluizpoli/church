import { typeTime } from '../_planning/helpers';
import { newEventOn } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.invalid.block-outside-event`: a second block ends after the Event. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('draft'),
    act('fill the title and add a block', async ({ page }) => {
      await page.getByLabel('Título').fill('Retiro');
      await page.getByRole('button', { name: 'Adicionar horário' }).click();
      await page.locator('#event-block-2-label-input').fill('Encerramento');
    }),
    act('end the second block after the Event', ({ page }) =>
      typeTime(page.getByTestId('event-block-2-end-time'), '23:00'),
    ),
  ],
});
