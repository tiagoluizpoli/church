import { emailOf, fillSignIn, PASSWORD } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `answer-availability.signed-out`: signing in leads back to Disponibilidade. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/availability'),
    act('sign in as Rafael', async ({ page }) => {
      await fillSignIn(page, {
        email: emailOf('volunteer'),
        password: PASSWORD,
      });
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.waitForURL((url) => url.pathname === '/app/availability');
      await page
        .getByText('Carregando consultas de disponibilidade…')
        .waitFor({ state: 'detached' });
    }),
  ],
});
