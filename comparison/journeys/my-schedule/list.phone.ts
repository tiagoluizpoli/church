import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.list.phone`: cards, and "Mês"/"Agrupar por" behind "Filtros" (Otávio). */
export default defineJourney({
  persona: 'leader',
  viewport: 'phone',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act('press Filtros', async ({ page }) => {
      await page.getByRole('button', { name: /^Filtros/ }).click();
      await page
        .getByRole('button', { name: /^Filtros/, expanded: true })
        .waitFor();
    }),
  ],
});
