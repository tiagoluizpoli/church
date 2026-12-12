import { act, defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.participation`: the totals and chart; a month opens its Shifts (Rafael). */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app', 'open Home'),
    act('open Novembro 2026', async ({ page }) => {
      await page.getByRole('button', { name: /^Novembro 2026:/ }).click();
      await page
        .getByRole('dialog')
        .or(page.getByRole('region', { name: /Novembro/ }))
        .first()
        .waitFor();
    }),
  ],
});
