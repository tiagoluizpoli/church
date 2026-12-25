import { openAccessOf, openPeople } from '../_shared/people';
import { ACCESS } from '@/app-calls';
import { act, defineJourney } from '@/journey';

/** Leaf `change-church-access.self.lower.home`: Sílvia leads no Ministry and goes to Início. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPeople(),
    act('open her own Acesso tab', ({ page }) =>
      openAccessOf(page, 'Sílvia Tavares'),
    ),
    act('remove her own Administrador access', async ({ page }) => {
      await page.getByRole('button', { name: ACCESS.takeAdmin }).click();
      await page
        .getByRole('alertdialog', {
          name: ACCESS.dropDialog,
        })
        .waitFor();
    }),
    act('confirm', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: ACCESS.takeConfirm })
        .click();
      // The toast shows before the slow reset and redirect: hold it at once.
      const toast = page.getByText(ACCESS.dropped).first();
      await toast.waitFor();
      await toast.hover();
      await page.waitForURL(
        (url) => url.pathname === '/app' || url.pathname === '/app/',
      );
    }),
  ],
});
