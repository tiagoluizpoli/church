import { openDecember, openServed, saveBlock } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.opt-out.saved`: confirmed and saved; the row says "Não atende". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('untick Serve neste horário', async ({ page }) => {
      await page.getByRole('checkbox', { name: 'Serve neste horário' }).click();
      await page.getByText('Deixar de servir neste horário?').waitFor();
    }),
    act('confirm Deixar de servir', async ({ page }) => {
      await page.getByRole('button', { name: 'Deixar de servir' }).click();
      await page
        .getByText('Deixar de servir neste horário?')
        .waitFor({ state: 'detached' });
    }),
    act('press Salvar', ({ page }) => saveBlock(page)),
  ],
});
