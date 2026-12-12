import { peopleListed, pickFilter, searchPeople } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.return-keeps-filters`: back from a person keeps the filters. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/people'),
    act('pick Kids and search Ferreira', async ({ page }) => {
      await pickFilter(page, 'Ministério', 'Kids');
      await page.waitForURL((url) => url.search.includes('ministryId='));
      await searchPeople(page, 'Ferreira');
    }),
    act('open Beatriz Ferreira', async ({ page }) => {
      await page.getByRole('link', { name: 'Ver Beatriz Ferreira' }).click();
      await page
        .getByRole('heading', { level: 1, name: 'Beatriz Ferreira' })
        .waitFor();
    }),
    act('go back', async ({ page }) => {
      await page.goBack();
      await page.waitForURL((url) => url.pathname === '/app/people');
      await peopleListed(page);
    }),
  ],
});
