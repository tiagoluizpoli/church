import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.renamed`: a group renamed in the preview. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('rename Pastora Helena', async ({ page }) => {
      const name = page.getByRole('textbox', {
        name: 'Renomear Pastora Helena',
      });
      await name.fill('Pastora Helena Duarte');
      await name.press('Enter');
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
