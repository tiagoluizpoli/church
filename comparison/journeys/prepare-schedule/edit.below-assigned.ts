import { openHorarios, openServed } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.edit.below-assigned`: fewer Auxiliares than already placed (Janeiro 2027). */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Janeiro 2027'),
    act('open the first served block', ({ page }) => openServed(page)),
    act('need no Auxiliar in Kids', async ({ page }) => {
      await page
        .getByRole('spinbutton', { name: /^Auxiliar em Kids/ })
        .first()
        .fill('0');
      await page
        .getByText(/^Pelo menos \d+: já atribuídos\.$/)
        .first()
        .waitFor();
    }),
  ],
});
