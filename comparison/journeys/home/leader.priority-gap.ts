import { act, defineJourney, navigate } from '@/journey';

/** Leaf `home.leader.priority-gap`: the "Agora" card names Kids's open places; "Abrir escala" opens it. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app', 'open Home'),
    act('press Abrir escala', async ({ page }) => {
      await page
        .getByRole('region', { name: 'Agora' })
        .getByRole('link', { name: 'Abrir escala' })
        .click();
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/schedules/'),
      );
    }),
  ],
});
