import { act, defineJourney, navigate } from '@/journey';

/** Leaf `recover-password.request.back-to-login`: "Voltar ao login". */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/forgot-password'),
    act('press Voltar ao login', async ({ page }) => {
      await page.getByRole('link', { name: 'Voltar ao login' }).click();
      await page.waitForURL((url) => url.pathname === '/login');
    }),
  ],
});
