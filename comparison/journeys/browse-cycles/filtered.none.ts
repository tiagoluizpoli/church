import { shown } from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-cycles.filtered.none`: nothing matches, then "Limpar filtros". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/cycles'),
    act('search for a name nothing has', async ({ page }) => {
      await page.getByRole('searchbox', { name: 'Nome' }).fill('Nada combina');
      await shown(page, 'Nenhum ciclo corresponde a estes filtros.');
    }),
    act('press Limpar filtros', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Limpar filtros' })
        .first()
        .click();
      await page.waitForURL((url) => !url.search.includes('search'));
      await page.getByRole('link', { name: /^Ver / }).first().waitFor();
    }),
  ],
});
