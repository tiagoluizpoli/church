import { openIdentity, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.empty`: the Church has no contact (setup removes the four seeded). */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('remove every contact', async ({ page }) => {
      for (let left = 4; left > 0; left -= 1) {
        await page.getByRole('button', { name: 'Remover contato 1' }).click();
      }
    }),
    saveChanges(),
  ],
});
