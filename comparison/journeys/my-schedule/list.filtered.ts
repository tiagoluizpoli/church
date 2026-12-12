import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.list.filtered`: a search narrows the list; counters and "Próxima escala" stay (Otávio). */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act('search "Quarta"', async ({ page }) => {
      await page
        .getByRole('searchbox', { name: /Buscar evento/ })
        .fill('Quarta');
      await page.waitForURL((url) => url.searchParams.has('search'));
    }),
  ],
});
