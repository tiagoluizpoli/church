import {
  contactRow,
  openIdentity,
  saveChanges,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.emptied`: Pastora Helena loses its contact and link. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act(
      'take the pastor’s phone and channel out of the group',
      async ({ page }) => {
        await contactRow(page, 3)
          .getByRole('combobox', { name: 'Pessoa ou ministério 3' })
          .fill('');
        await socialRow(page, 3)
          .getByRole('combobox', { name: 'Pessoa ou ministério 3' })
          .fill('');
      },
    ),
    saveChanges(),
  ],
});
