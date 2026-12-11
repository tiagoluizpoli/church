import { act, defineJourney, navigate } from '@/journey';

/** Leaf `open-app-entry.signed-in.unknown-page`: an app address that does not exist. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      '/app/pagina-que-nao-existe',
      'open an address that does not exist',
    ),
    act('press Ir para o início', async ({ page }) => {
      await page.getByRole('link', { name: 'Ir para o início' }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
