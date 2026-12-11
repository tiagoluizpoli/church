import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `home.serving.updates`: the "Notificações" card with the unread count,
 * the newest four and "e mais N não lidas"; clicking one opens where it points
 * (Natália, 9 unread).
 */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app', 'open Home'),
    act('open the newest notification', async ({ page }) => {
      await page
        .getByRole('button', { name: /^Não lida:/ })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname !== '/app');
    }),
    navigate('/app', 'go back to Home'),
  ],
});
