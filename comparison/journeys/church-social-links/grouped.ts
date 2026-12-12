import {
  openIdentity,
  openPublicPage,
  saveChanges,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.grouped`: the Facebook page goes under Louvor. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('put the Facebook link in Louvor', ({ page }) =>
      socialRow(page, 4)
        .getByRole('combobox', { name: 'Pessoa ou ministério 4' })
        .fill('Louvor'),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
