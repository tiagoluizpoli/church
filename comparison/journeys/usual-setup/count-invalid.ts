import { count, openBlock, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.count-invalid`: a negative count is marked; Salvar stays disabled. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('type -1 Auxiliares in Kids', async ({ page }) => {
      await count(page, 'Auxiliar em Kids, Horário inteiro').fill('-1');
      await page
        .getByText('Corrija as contagens destacadas antes de salvar.')
        .waitFor();
    }),
  ],
});
