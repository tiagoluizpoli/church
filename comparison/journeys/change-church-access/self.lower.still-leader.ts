import { giveAdmin, openAccessOf, openPeople } from '../_shared/people';
import { ACCESS } from '@/app-calls';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `change-church-access.self.lower.still-leader`: Natália, Kids leader, steps down as Administrador. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: the Church admin makes Natália Administrador.
    openPeople(),
    act('make Natália Administrador', async ({ page }) => {
      await openAccessOf(page, 'Natália Viana');
      await giveAdmin(page);
      const toast = page.getByText(ACCESS.given('Natália Viana')).first();
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    signInAs('ministry-admin'),
    openPeople('open Pessoas as Natália'),
    act('open her own Acesso tab', ({ page }) =>
      openAccessOf(page, 'Natália Viana'),
    ),
    act('remove her own Administrador access', async ({ page }) => {
      await page.getByRole('button', { name: ACCESS.takeAdmin }).click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: ACCESS.takeConfirm })
        .click();
      const toast = page.getByText(ACCESS.dropped).first();
      await toast.waitFor();
      await toast.hover();
    }),
  ],
});
