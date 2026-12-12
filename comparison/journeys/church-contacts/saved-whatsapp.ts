import {
  addContact,
  contactRow,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.saved-whatsapp`: a public WhatsApp phone, then the public page. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add a phone marked WhatsApp', async ({ page }) => {
      await addContact(page);
      await contactRow(page, 5)
        .getByRole('textbox', { name: 'Telefone' })
        .fill('(19) 98888-7777');
      await contactRow(page, 5)
        .getByRole('checkbox', { name: 'WhatsApp' })
        .check();
    }),
    act('make it public', async ({ page }) => {
      await contactRow(page, 5)
        .getByRole('switch', { name: 'Público' })
        .click();
      await page.getByRole('button', { name: 'Tornar público' }).click();
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
