import { act, defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.agenda`: "Próximas escalas" by week, and "Ver tudo" to Minha escala (Otávio). */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app', 'open Home'),
    act('press Ver tudo', async ({ page }) => {
      await page.getByRole('link', { name: 'Ver tudo' }).first().click();
      await page.waitForURL((url) => url.pathname === '/app/my-schedule');
    }),
  ],
});
