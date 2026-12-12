import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `sign-in.return.several-churches`: a link into a Church asks to sign
 * in; a person in two Churches then picks one in the lobby and lands on its
 * Home, not on the linked page.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/people', 'open a link to Pessoas'),
    act('sign in as the Church owner', ({ page }) =>
      signInThroughForm(page, emailOf('church-owner')),
    ),
    act('choose Igreja Semente', async ({ page }) => {
      await page.getByRole('button', { name: /Igreja Semente/ }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
