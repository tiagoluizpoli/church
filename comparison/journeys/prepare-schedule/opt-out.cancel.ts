import { openDecember, openServed } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.opt-out.cancel`: "Cancelar" in "Deixar de servir neste horário?". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('untick Serve neste horário', async ({ page }) => {
      await page.getByRole('checkbox', { name: 'Serve neste horário' }).click();
      await page.getByText('Deixar de servir neste horário?').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page
        .getByText('Deixar de servir neste horário?')
        .waitFor({ state: 'detached' });
    }),
  ],
});
