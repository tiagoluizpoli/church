import { openMembers } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-members.open-person`: the eye opens the person in People. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    act('press the eye on Alice Dias', async ({ page }) => {
      await page.getByRole('link', { name: 'Ver Alice Dias' }).click();
      await page
        .getByRole('heading', { level: 1, name: 'Alice Dias' })
        .waitFor();
    }),
  ],
});
