import { count, openBlock, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.cancel`: Cancelar returns to the list; nothing is saved. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('change a count', ({ page }) =>
      count(page, 'Auxiliar em Kids, Horário inteiro').fill('9'),
    ),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('main')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page.getByText('Sair sem salvar?').waitFor();
    }),
    act('press Descartar e sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Descartar e sair' }).click();
      await page
        .getByRole('grid', { name: 'Configuração padrão por horário' })
        .waitFor();
    }),
  ],
});
