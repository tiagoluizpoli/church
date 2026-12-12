import { requestReset, resetToken } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `recover-password.reset.changed`: the new password is accepted; you
 * land on sign-in with the notice and every other session is signed out.
 */
export default defineJourney({
  persona: 'volunteer',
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
    navigate('/app', 'go back to an app page'),
  ],
});
