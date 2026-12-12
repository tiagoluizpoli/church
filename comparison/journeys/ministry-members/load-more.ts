import { openMembers } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-members.load-more`: Carregar mais adds the next members. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMembers('Kids'),
    act('press Carregar mais', async ({ page }) => {
      const rows = page
        .getByRole('grid', { name: 'Membros de Kids' })
        .getByRole('row');
      const before = await rows.count();
      await page.getByRole('button', { name: 'Carregar mais' }).click();
      await page.waitForFunction(
        (count) =>
          document.querySelectorAll('[role="grid"] [role="row"]').length >
          count,
        before,
      );
    }),
  ],
});
