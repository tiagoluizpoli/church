import { openDecember, openServed, saveBlock, tickServes } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.opt-in.from-usual-setup`: re-serving a block takes the Usual setup. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('stop serving a block the Usual setup serves', async ({ page }) => {
      await openServed(page);
      await page.getByRole('checkbox', { name: 'Serve neste horário' }).click();
      await page.getByRole('button', { name: 'Deixar de servir' }).click();
      await saveBlock(page);
    }),
    act('open it again and tick Serve', async ({ page }) => {
      await page
        .getByRole('row')
        .filter({ hasText: 'Não atende' })
        .nth(1)
        .getByRole('link')
        .click();
      await page.getByRole('button', { name: 'Fechar horário' }).waitFor();
      await tickServes(page);
    }),
    act('press Salvar', ({ page }) => saveBlock(page)),
  ],
});
