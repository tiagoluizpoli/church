import { chooseMode, goBack, openEventGroups } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.leave-discard`: unsaved change, browser Back, "Descartar e sair". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups(),
    chooseMode('Separar em grupos'),
    goBack(),
    act('press Descartar e sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Descartar e sair' }).click();
      await page.waitForURL((url) => !url.pathname.endsWith('/event-groups'));
    }),
  ],
});
