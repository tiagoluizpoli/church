import { toastCloses } from '../_people';
import { count, openBlock, openUsualSetup, saveButton } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.saved-whole`: Culto 08:00 now served by one whole-block Shift. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 08:00'),
    act('tick Serve neste horário', ({ page }) =>
      page.getByRole('checkbox', { name: 'Serve neste horário' }).check(),
    ),
    act('fill the counts', async ({ page }) => {
      await count(page, 'Auxiliar em Kids, Horário inteiro').fill('4');
      await count(page, 'Líder em Kids, Horário inteiro').fill('1');
    }),
    act('press Salvar', async ({ page }) => {
      await saveButton(page).click();
      await toastCloses(page, 'Configuração padrão salva');
      await page
        .getByRole('grid', { name: 'Configuração padrão por horário' })
        .waitFor();
    }),
  ],
});
