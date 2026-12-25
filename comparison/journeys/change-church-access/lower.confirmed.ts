import { openAccessOf, openPeople } from '../_shared/people';
import { ACCESS } from '@/app-calls';
import { act, defineJourney } from '@/journey';

/** Leaf `change-church-access.lower.confirmed`: Sílvia is no longer Administrador. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openPeople(),
    act('open Sílvia Tavares’s Acesso tab', ({ page }) =>
      openAccessOf(page, 'Sílvia Tavares'),
    ),
    act('press Remover Administrador', async ({ page }) => {
      await page.getByRole('button', { name: ACCESS.takeAdmin }).click();
      await page.getByRole('alertdialog').waitFor();
    }),
    act('confirm', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: ACCESS.takeConfirm })
        .click();
      const toast = page.getByText(ACCESS.taken('Sílvia Tavares')).first();
      await toast.waitFor();
      await toast.hover();
    }),
  ],
});
