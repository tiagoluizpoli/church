import { fillHeadcounts, openDecember, openServed } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.edit.nobody-needed`: every count 0; Save stays off. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('set every count to 0', async ({ page }) => {
      await fillHeadcounts(page, '0');
      await page
        .getByText(
          'Informe pelo menos uma pessoa necessária ou desative Serve.',
        )
        .waitFor();
    }),
  ],
});
