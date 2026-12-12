import { fillSignIn } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.form-invalid`: a bad e-mail and a short password are refused on the page. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('fill a bad e-mail and a short password', ({ page }) =>
      fillSignIn(page, { email: 'nao-e-um-email', password: '1234' }),
    ),
    act('press Entrar', async ({ page }) => {
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.getByText('Informe um e-mail válido.').waitFor();
    }),
  ],
});
