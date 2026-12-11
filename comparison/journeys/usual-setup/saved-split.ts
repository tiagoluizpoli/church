import { toastCloses } from '../_people';
import { count, openBlock, openUsualSetup, saveButton } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.saved-split`: two equal Shifts, counts kept per Shift. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('choose Turnos iguais', ({ page }) =>
      page.getByRole('radio', { name: 'Turnos iguais' }).check(),
    ),
    act('fill the counts of both Shifts', async ({ page }) => {
      await count(page, 'Auxiliar em Kids, Turno 1').fill('3');
      await count(page, 'Líder em Kids, Turno 1').fill('1');
      await count(page, 'Auxiliar em Kids, Turno 2').fill('2');
      await count(page, 'Auxiliar em Maternal, Turno 2').fill('2');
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
