import { toastCloses } from '../_people';
import { openBlock, openUsualSetup, saveButton } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.not-served`: untick Serve and save; the block reads Não serve. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('untick Serve neste horário', ({ page }) =>
      page.getByRole('checkbox', { name: 'Serve neste horário' }).uncheck(),
    ),
    act('press Salvar', async ({ page }) => {
      await saveButton(page).click();
      await toastCloses(page, 'Configuração padrão salva');
      await page
        .getByRole('grid', { name: 'Configuração padrão por horário' })
        .waitFor();
    }),
  ],
});
