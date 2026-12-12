import { emailOf, fillSignIn } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.wrong-credentials`: a wrong password keeps you on sign-in with a message. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('fill a known e-mail and a wrong password', ({ page }) =>
      fillSignIn(page, {
        email: emailOf('volunteer'),
        password: 'senha-errada-123',
      }),
    ),
    act('press Entrar', async ({ page }) => {
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.getByText('E-mail ou senha incorretos.').waitFor();
    }),
    act('try an e-mail with no account', async ({ page }) => {
      await fillSignIn(page, {
        email: 'ninguem@exemplo.test',
        password: 'senha-errada-123',
      });
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.getByText('E-mail ou senha incorretos.').waitFor();
    }),
  ],
});
