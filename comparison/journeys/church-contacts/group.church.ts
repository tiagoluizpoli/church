import {
  contactRow,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.church`: an empty group puts the contact in “Da igreja”. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('empty the Louvor contact’s group', ({ page }) =>
      contactRow(page, 4)
        .getByRole('combobox', { name: 'Pessoa ou ministério 4' })
        .fill(''),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
