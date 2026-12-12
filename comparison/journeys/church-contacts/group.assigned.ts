import {
  contactRow,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.assigned`: one contact joins “louvor”, another a new group. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('put contact 1 in “louvor”', ({ page }) =>
      contactRow(page, 1)
        .getByRole('combobox', { name: 'Pessoa ou ministério 1' })
        .fill('louvor'),
    ),
    act('put contact 2 in a new group', ({ page }) =>
      contactRow(page, 2)
        .getByRole('combobox', { name: 'Pessoa ou ministério 2' })
        .fill('Secretaria'),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
