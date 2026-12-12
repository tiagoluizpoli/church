import { openDecember, openNotServed, saveBlock, tickServes } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.filter.needs-attention`: a block opted in with no people needed is flagged. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('opt in a block the Usual setup leaves out', async ({ page }) => {
      await openNotServed(page);
      await tickServes(page);
      await saveBlock(page);
    }),
    act('press Horários precisando de atenção', async ({ page }) => {
      await page
        .getByRole('button', { name: /^Horários precisando de atenção/ })
        .click();
      await page.waitForURL(() => true);
      await page.getByText('1 horário encontrado').waitFor();
    }),
  ],
});
