import { requestReset, resetToken } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `recover-password.signed-in.reset`: a reset link works while signed
 * in; the change signs you out and lands on sign-in.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app', 'open the app'),
    act('open the reset link from the e-mail', async (context) => {
      await requestReset(context, 'leader');
      const token = await resetToken(context, 'leader');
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
