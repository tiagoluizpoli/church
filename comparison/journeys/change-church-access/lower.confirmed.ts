import { openAccessOf, openPeople } from '../_shared/people';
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
      await page.getByRole('button', { name: 'Remover Administrador' }).click();
      await page.getByRole('alertdialog').waitFor();
    }),
    act('confirm', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Remover Administrador' })
        .click();
      const toast = page
        .getByText('Sílvia Tavares não é mais Administrador.')
        .first();
      await toast.waitFor();
      await toast.hover();
    }),
  ],
});
