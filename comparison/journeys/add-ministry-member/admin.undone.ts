import { tickRole } from '../_add-dialog';
import {
  membersShown,
  openAddPerson,
  openMembers,
  pickCandidate,
  pressAddNamed,
} from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.admin.undone`: Desfazer in time; Alice leaves the list. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    pickCandidate('Alice Martins'),
    tickRole('Auxiliar'),
    // One step: the toast counts down, so it is never captured mid-window.
    act('press Adicionar Alice Martins, then Desfazer', async ({ page }) => {
      await pressAddNamed(page, 'Alice Martins');
      const toast = page
        .locator('[data-sonner-toast]')
        .filter({ hasText: /faz parte de/ });
      await toast.getByRole('button', { name: 'Desfazer' }).click();
      await toast.waitFor({ state: 'detached' });
      await page
        .getByRole('row', { name: /^Alice Martins/ })
        .waitFor({ state: 'detached' });
      await membersShown(page);
    }),
  ],
});
