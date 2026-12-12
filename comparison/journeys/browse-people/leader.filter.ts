import { peopleListed, pickFilter, searchPeople } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.leader.filter`: search and filters within the leader's Ministries. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app/people'),
    act('search Martins', ({ page }) => searchPeople(page, 'Martins')),
    act('clear the search and pick Acesso Administrador', async ({ page }) => {
      await page.getByRole('searchbox', { name: 'Nome ou e-mail' }).fill('');
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => !url.searchParams.has('search'));
      await pickFilter(page, 'Acesso', 'Administrador');
      await page.waitForURL((url) => url.search.includes('access=admin'));
      await peopleListed(page);
    }),
  ],
});
