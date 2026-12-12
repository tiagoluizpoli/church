import { count, openBlock, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.leave-unsaved`: leaving drops the draft without a warning. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('change a count', ({ page }) =>
      count(page, 'Auxiliar em Kids, Horário inteiro').fill('9'),
    ),
    act('open the Membros tab', async ({ page }) => {
      await page
        .getByRole('navigation', { name: 'Seções do ministério' })
        .getByRole('link', { name: 'Membros', exact: true })
        .click();
      await page.getByText('Sair sem salvar?').waitFor();
    }),
    act('press Descartar e sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Descartar e sair' }).click();
      await page.waitForURL((url) => url.pathname.endsWith('/members'));
    }),
    act('go back to the block', async ({ page }) => {
      await page.goBack();
      await page
        .getByRole('checkbox', { name: 'Serve neste horário' })
        .waitFor();
    }),
  ],
});
