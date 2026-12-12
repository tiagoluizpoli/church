import { openAsk, openDecember } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.cancel`: the dialog closes and nothing is sent. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open Pedir disponibilidade', ({ page }) => openAsk(page)),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
