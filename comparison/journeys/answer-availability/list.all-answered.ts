import { checkLoaded, openList } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.list.all-answered`: Rafael's Kids requests are answered; one opens to review. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Disponibilidade', openList),
    act('open Revisar Kids · Fevereiro 2027', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Revisar Kids · Fevereiro 2027' })
        .click();
      await checkLoaded(page, 'Kids · Fevereiro 2027');
    }),
  ],
});
