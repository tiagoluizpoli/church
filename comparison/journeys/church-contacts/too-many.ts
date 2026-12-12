import {
  addContact,
  choose,
  contactRow,
  openIdentity,
  saveRefused,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.too-many`: a 51st contact is refused with no marked row. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add 47 e-mail contacts, 51 in all', async ({ page }) => {
      for (let n = 5; n <= 51; n += 1) {
        await addContact(page);
        await choose(
          page,
          contactRow(page, n).getByRole('combobox', { name: `Tipo ${n}` }),
          'E-mail',
        );
        await contactRow(page, n)
          .getByRole('textbox', { name: 'E-mail' })
          .fill(`contato${n}@igreja-semente.test`);
      }
    }),
    saveRefused(),
  ],
});
