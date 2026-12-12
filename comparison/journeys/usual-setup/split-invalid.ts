import { openBlock, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.split-invalid`: a Shift count of 0 hides the counts. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('choose Turnos iguais', ({ page }) =>
      page.getByRole('radio', { name: 'Turnos iguais' }).check(),
    ),
    act('type 0 Turnos', async ({ page }) => {
      await page
        .getByRole('spinbutton', { name: 'Número de Turnos' })
        .fill('0');
      await page
        .getByText(
          'Corrija os horários dos Turnos para informar as pessoas necessárias.',
        )
        .waitFor();
    }),
  ],
});
