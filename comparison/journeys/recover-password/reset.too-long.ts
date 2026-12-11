import { requestReset, resetToken } from '../_lib/access';
import { act, defineJourney } from '@/journey';

/** Leaf `recover-password.reset.too-long`: the server refuses a password as too long. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the reset link from the e-mail', async (context) => {
      await requestReset(context, 'volunteer');
      await context.open(
        `/reset-password?token=${await resetToken(context, 'volunteer')}`,
      );
    }),
    act('send a 200-character password', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'Nova senha' })
        .fill('a'.repeat(200));
      await page.getByRole('button', { name: 'Alterar senha' }).click();
      await page.getByText('A senha é muito longa.').waitFor();
    }),
  ],
});
