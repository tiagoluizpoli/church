import { openAccessOf, openPeople, removeAdmin } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `change-church-access.self.last-admin`: the only Administrador cannot step down. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Sílvia stops being Administrador, so Helena is the only one.
    openPeople(),
    act('remove Sílvia’s Administrador access', async ({ page }) => {
      await openAccessOf(page, 'Sílvia Tavares');
      await removeAdmin(page, 'Sílvia Tavares não é mais Administrador.');
    }),
    act('open Helena Duarte’s own Acesso tab', async ({ open, page }) => {
      await open('/app/people');
      await openAccessOf(page, 'Helena Duarte');
    }),
    act('remove her own Administrador access', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover Administrador' }).click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Remover Administrador' })
        .click();
      const refused = page
        .getByText(/^A Igreja precisa de pelo menos um Administrador/)
        .first();
      await refused.waitFor();
      await refused.hover();
    }),
  ],
});
