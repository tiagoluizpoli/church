import { editorShown, openDecember, openServed } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.panel.step`: the arrows open the neighbouring blocks, "Não atende" named. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('press the next arrow', async ({ page }) => {
      await page.getByRole('button', { name: /^Próximo: / }).click();
      await editorShown(page);
    }),
    act('press the previous arrow twice', async ({ page }) => {
      await page.getByRole('button', { name: /^Anterior: / }).click();
      await editorShown(page);
      await page.getByRole('button', { name: /^Anterior: / }).click();
      await editorShown(page);
    }),
  ],
});
