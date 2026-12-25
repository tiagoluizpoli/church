import { openAccessOf, openPeople, startGiveAdmin } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `change-church-access.raise.cancel`: “Tornar Administrador”, then cancel. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPeople(),
    act('open Rafael Moura’s Acesso tab', ({ page }) =>
      openAccessOf(page, 'Rafael Moura'),
    ),
    act('press Tornar Administrador', async ({ page }) => {
      await startGiveAdmin(page);
    }),
    act('press Cancelar', async ({ page }) => {
      const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
