import { openAccessOf, openPeople } from '../_shared/people';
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
      await page.getByRole('button', { name: 'Tornar Administrador' }).click();
      await page.getByRole('alertdialog').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
  ],
});
