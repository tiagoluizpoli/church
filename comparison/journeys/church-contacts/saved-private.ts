import {
  addContact,
  contactRow,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.saved-private`: a new phone, left private, is saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add a contact with a phone', async ({ page }) => {
      await addContact(page);
      await contactRow(page, 5)
        .getByRole('textbox', { name: 'Telefone' })
        .fill('(19) 98888-7777');
      await contactRow(page, 5)
        .getByRole('textbox', { name: 'Descrição' })
        .fill('Tesouraria');
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
