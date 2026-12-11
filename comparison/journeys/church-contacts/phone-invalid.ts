import {
  addContact,
  contactRow,
  openIdentity,
  saveRefused,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.phone-invalid`: a phone without area code is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add a contact with a short phone', async ({ page }) => {
      await addContact(page);
      await contactRow(page, 5)
        .getByRole('textbox', { name: 'Telefone' })
        .fill('98888-77');
    }),
    saveRefused(),
  ],
});
