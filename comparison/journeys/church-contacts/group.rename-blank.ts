import { openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.rename-blank`: a cleared group name is quietly refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('clear Louvor’s name', async ({ page }) => {
      const name = page.getByRole('textbox', { name: 'Renomear Louvor' });
      await name.fill('');
      await name.press('Enter');
      await name.blur();
    }),
  ],
});
