import { count, openBlock, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.counts-missing`: every count 0 asks for one or to turn Serve off. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('set every count to 0', async ({ page }) => {
      for (const role of ['Auxiliar', 'Líder']) {
        for (const sector of ['Kids', 'Maternal']) {
          await count(page, `${role} em ${sector}, Horário inteiro`).fill('0');
        }
      }
      await page
        .getByText(
          'Informe pelo menos uma pessoa necessária ou desative Serve.',
        )
        .waitFor();
    }),
  ],
});
