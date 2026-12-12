import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.merged`: renaming to another group’s name merges them. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('rename Pastora Helena to Louvor', async ({ page }) => {
      const name = page.getByRole('textbox', {
        name: 'Renomear Pastora Helena',
      });
      await name.fill('Louvor');
      await name.press('Enter');
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
