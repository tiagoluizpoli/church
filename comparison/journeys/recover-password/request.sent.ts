import { emailOf } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

const SENT = 'Se existir uma conta para este e-mail, enviamos um link.';

/** Leaf `recover-password.request.sent`: the same answer for a known and an unknown e-mail. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/forgot-password'),
    act('send a known e-mail', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'E-mail' })
        .fill(emailOf('volunteer'));
      await page
        .getByRole('button', { name: 'Enviar link de redefinição' })
        .click();
      await page.getByText(SENT).waitFor();
    }),
    navigate('/forgot-password', 'open the request page again'),
    act('send an unknown e-mail', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'E-mail' })
        .fill('ninguem@exemplo.test');
      await page
        .getByRole('button', { name: 'Enviar link de redefinição' })
        .click();
      await page.getByText(SENT).waitFor();
    }),
  ],
});
