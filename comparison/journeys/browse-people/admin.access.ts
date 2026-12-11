import { peopleListed, pickFilter, searchPeople } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.admin.access`: an Acesso filter, combined with search and Ministry. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/people'),
    act('pick Acesso Administrador', async ({ page }) => {
      await pickFilter(page, 'Acesso', 'Administrador');
      await page.waitForURL((url) => url.search.includes('access=admin'));
      await peopleListed(page);
    }),
    act('pick Acesso Líder do ministério', async ({ page }) => {
      await pickFilter(page, 'Acesso', 'Líder do ministério');
      await page.waitForURL((url) => url.search.includes('access=leader'));
      await peopleListed(page);
    }),
    act('pick Acesso Voluntário', async ({ page }) => {
      await pickFilter(page, 'Acesso', 'Voluntário');
      await page.waitForURL((url) => url.search.includes('access=volunteer'));
      await peopleListed(page);
    }),
    act('also pick Projeção', async ({ page }) => {
      await pickFilter(page, 'Ministério', 'Projeção');
      await page.waitForURL((url) => url.search.includes('ministryId='));
      await peopleListed(page);
    }),
    act('also search Silva', ({ page }) => searchPeople(page, 'Silva')),
  ],
});
