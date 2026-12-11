import { openMembers } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.invite-instead`: Convidar pessoa opens with Kids chosen. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    act('press Convidar pessoa', async ({ page }) => {
      await page.getByRole('button', { name: 'Convidar pessoa' }).click();
      await page.getByRole('dialog').waitFor();
    }),
  ],
});
