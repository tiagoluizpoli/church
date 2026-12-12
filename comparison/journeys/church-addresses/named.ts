import {
  addressDialog,
  confirmAddress,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.named`: a public address without “Nome do local”. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act(
      'clear Célula na casa do Marcos’s name and make it public',
      async ({ page }) => {
        await page
          .getByRole('button', { name: 'Editar Célula na casa do Marcos' })
          .click();
        await addressDialog(page)
          .getByRole('textbox', { name: 'Nome do local' })
          .fill('');
        await addressDialog(page)
          .getByRole('switch', { name: /^Público/ })
          .click();
        await confirmAddress(page, 'Aplicar');
      },
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
