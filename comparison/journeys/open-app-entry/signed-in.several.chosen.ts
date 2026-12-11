import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `open-app-entry.signed-in.several.chosen`: a person in two Churches
 * chose Igreja Colheita since signing in; opening the app again lands there,
 * on the page opened.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/select-church', 'open the Church lobby'),
    act('choose Igreja Colheita', async ({ page }) => {
      await page.getByRole('button', { name: /Igreja Colheita/ }).click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
    navigate('/app/notifications', 'open a page of the app again'),
    navigate('/', 'open the site address again'),
  ],
});
