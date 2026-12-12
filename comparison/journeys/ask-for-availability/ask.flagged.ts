import {
  editorShown,
  openNotServed,
  saveBlock,
  tickServes,
} from '../prepare-schedule/_editor';
import { openDecember } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.flagged`: a served Shift with no people needed holds the ask. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('opt in a block the Usual setup leaves out', async ({ page }) => {
      await openNotServed(page);
      await tickServes(page);
      await saveBlock(page);
    }),
    act('follow the flagged block', async ({ page }) => {
      await page
        .getByText(
          'Defina a quantidade de pessoas nos turnos sinalizados antes de pedir disponibilidade.',
        )
        .waitFor();
      await page
        .getByRole('link', { name: /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/ })
        .first()
        .click();
      await editorShown(page);
    }),
  ],
});
