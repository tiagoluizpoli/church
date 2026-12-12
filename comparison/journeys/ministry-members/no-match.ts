import { membersShown, openMembers, searchMembers } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-members.no-match`: nobody matches; Limpar filtros brings everyone back. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openMembers('Kids'),
    act('search a name nobody has', ({ page }) =>
      searchMembers(page, 'Zzninguém'),
    ),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
      await page.waitForURL((url) => !url.searchParams.has('search'));
      await membersShown(page);
    }),
  ],
});
