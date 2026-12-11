import { requestReset, resetToken } from '../_lib/access';
import { act, defineJourney } from '@/journey';

/** Leaf `recover-password.reset.too-short`: a new password under 8 characters. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the reset link from the e-mail', async (context) => {
      await requestReset(context, 'volunteer');
      await context.open(
        `/reset-password?token=${await resetToken(context, 'volunteer')}`,
      );
    }),
    act('send a short password', async ({ page }) => {
      await page.getByRole('textbox', { name: 'Nova senha' }).fill('curta');
      await page.getByRole('button', { name: 'Alterar senha' }).click();
      await page
        .getByText('A senha deve ter pelo menos 8 caracteres.')
        .waitFor();
    }),
  ],
});
