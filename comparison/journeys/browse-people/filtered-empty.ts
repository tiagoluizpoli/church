import { searchPeople } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.filtered-empty`: filters that match nobody, then Limpar filtros. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/people'),
    act('search a name nobody has', ({ page }) =>
      searchPeople(page, 'Zzninguém'),
    ),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
      await page.waitForURL((url) => !url.searchParams.has('search'));
      await page.getByRole('grid', { name: 'Pessoas' }).waitFor();
    }),
  ],
});
