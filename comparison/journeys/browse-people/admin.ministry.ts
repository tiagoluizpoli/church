import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.admin.ministry`: a Church admin filters People by one Ministry. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/people'),
    act('open the Ministério filter', ({ page }) =>
      page.getByRole('combobox', { name: 'Ministério' }).click(),
    ),
    act('pick Intercessão', async ({ page }) => {
      await page.getByRole('option', { name: 'Intercessão' }).click();
      await page.waitForURL((url) => url.search.includes('ministry'));
    }),
  ],
});
