import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-out.no-access`: "Sair" on "Sem acesso à Igreja". */
export default defineJourney({
  persona: 'no-church',
  steps: [
    navigate('/app', 'open the app'),
    act('press Sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Sair' }).click();
      await page.waitForURL((url) => url.pathname === '/login');
    }),
  ],
});
