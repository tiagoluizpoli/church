import { openAddPerson, openMembers } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.candidates-more`: Carregar mais adds the next candidates. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    act('press Carregar mais', async ({ page }) => {
      const dialog = page.getByRole('dialog');
      const before = await dialog.getByRole('radio').count();
      await dialog.getByRole('button', { name: 'Carregar mais' }).click();
      await page.waitForFunction(
        (count) =>
          document.querySelectorAll('[role="dialog"] [role="radio"]').length >
          count,
        before,
      );
    }),
  ],
});
