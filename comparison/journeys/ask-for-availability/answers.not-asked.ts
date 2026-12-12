import { openDecember } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.answers.not-asked`: the Respostas meter says "não pedida", with its info. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember({ screen: 'assign' }),
    act('press the info button', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Sobre a disponibilidade não pedida' })
        .click();
      await page
        .getByRole('tooltip')
        .or(page.getByRole('dialog'))
        .first()
        .waitFor();
    }),
  ],
});
