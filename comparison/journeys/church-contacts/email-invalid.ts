import {
  addContact,
  choose,
  contactRow,
  openIdentity,
  saveRefused,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.email-invalid`: an e-mail that is not an address is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add an e-mail contact', async ({ page }) => {
      await addContact(page);
      await choose(
        page,
        contactRow(page, 5).getByRole('combobox', { name: 'Tipo 5' }),
        'E-mail',
      );
    }),
    act('type a broken e-mail', ({ page }) =>
      contactRow(page, 5)
        .getByRole('textbox', { name: 'E-mail' })
        .fill('secretaria@'),
    ),
    saveRefused(),
  ],
});
