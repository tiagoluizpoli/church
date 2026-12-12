import { membersShown, openMembers, searchMembers } from '../_members';
import { pickFilter } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-members.filtered`: search and filters, kept when coming back from a person. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    act('search Silva', ({ page }) => searchMembers(page, 'Silva')),
    act('pick Função Auxiliar', async ({ page }) => {
      await pickFilter(page, 'Função', 'Auxiliar');
      await page.waitForURL((url) => url.searchParams.has('roleId'));
      await membersShown(page);
    }),
    act('pick Entra como Voluntário', async ({ page }) => {
      await pickFilter(page, 'Entra como', 'Voluntário');
      await page.waitForURL(
        (url) => url.searchParams.get('level') === 'volunteer',
      );
      await membersShown(page);
    }),
    act('open Daniel Silva', async ({ page }) => {
      await page.getByRole('link', { name: 'Ver Daniel Silva' }).click();
      await page
        .getByRole('heading', { level: 1, name: 'Daniel Silva' })
        .waitFor();
    }),
    act('go back', async ({ page }) => {
      await page.goBack();
      await page.waitForURL((url) => url.pathname.endsWith('/members'));
      await membersShown(page);
    }),
  ],
});
