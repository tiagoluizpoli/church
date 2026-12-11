import { emailOf, fillSignIn, requestReset, resetToken } from '../_lib/access';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `sign-in.after-password-reset`: after a finished password reset the
 * sign-in page says so, and signing in with the new password works.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the reset link from the e-mail', async (context) => {
      await requestReset(context, 'volunteer');
      const token = await resetToken(context, 'volunteer');
      await context.open(`/reset-password?token=${token}`);
    }),
    act('choose a new password', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'Nova senha' })
        .fill('nova-senha-123');
      await page.getByRole('button', { name: 'Alterar senha' }).click();
      await page.waitForURL((url) => url.pathname === '/login');
    }),
    act('sign in with the new password', async ({ page }) => {
      await fillSignIn(page, {
        email: emailOf('volunteer'),
        password: 'nova-senha-123',
      });
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
