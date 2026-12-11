import { openAccessOf, openPeople } from '../_shared/people';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `change-church-access.self.lower.still-leader`: Natália, Kids leader, steps down as Administrador. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: the Church admin makes Natália Administrador.
    openPeople(),
    act('make Natália Administrador', async ({ page }) => {
      await openAccessOf(page, 'Natália Viana');
      await page.getByRole('button', { name: 'Tornar Administrador' }).click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Tornar Administrador' })
        .click();
      const toast = page
        .getByText('Natália Viana agora é Administrador.')
        .first();
      await toast.waitFor();
      await toast.waitFor({ state: 'detached' });
    }),
    signInAs('ministry-admin'),
    openPeople('open Pessoas as Natália'),
    act('open her own Acesso tab', ({ page }) =>
      openAccessOf(page, 'Natália Viana'),
    ),
    act('remove her own Administrador access', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover Administrador' }).click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Remover Administrador' })
        .click();
      const toast = page
        .getByText('Você não é mais Administrador desta Igreja.')
        .first();
      await toast.waitFor();
      await toast.hover();
    }),
  ],
});
