import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-out.church-lobby`: "Sair" in the Church lobby on the way in. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('sign in as the Church owner', ({ page }) =>
      signInThroughForm(page, emailOf('church-owner')),
    ),
    act('press Sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Sair' }).click();
      await page.waitForURL((url) => url.pathname === '/login');
    }),
  ],
});
