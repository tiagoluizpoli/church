import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `app-navigation.phone.top-bar`: the top bar names the page under the
 * Church (not on Notificações); with two Churches the name opens "Suas igrejas".
 */
export default defineJourney({
  persona: 'church-owner',
  viewport: 'phone',
  steps: [
    navigate('/app/people'),
    navigate('/app/notifications'),
    act('tap the Church name', async ({ page }) => {
      await page
        .getByRole('button', { name: /Igreja Semente/ })
        .first()
        .click();
      await page.getByRole('menu').waitFor();
    }),
  ],
});
