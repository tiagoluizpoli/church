import { peopleListed, pickFilter } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.admin.without-ministry`: only people in no Ministry. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/people'),
    act('pick Sem ministério', async ({ page }) => {
      await pickFilter(page, 'Ministério', 'Sem ministério');
      await page.waitForURL((url) => url.search.includes('ministryId=none'));
      await peopleListed(page);
    }),
    act('add Acesso Voluntário', async ({ page }) => {
      await pickFilter(page, 'Acesso', 'Voluntário');
      await page.waitForURL((url) => url.search.includes('access=volunteer'));
      await peopleListed(page);
    }),
  ],
});
