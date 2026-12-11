import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.forgot-password-link`: "Esqueceu a senha?" opens the request page. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('press Esqueceu a senha?', async ({ page }) => {
      await page.getByRole('link', { name: 'Esqueceu a senha?' }).click();
      await page.waitForURL((url) => url.pathname === '/forgot-password');
    }),
  ],
});
