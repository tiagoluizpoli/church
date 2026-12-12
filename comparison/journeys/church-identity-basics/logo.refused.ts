import {
  cropDialog,
  drawnImage,
  openIdentity,
  pickLogo,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.refused`: a framed 100×80 image is too small for the server. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    pickLogo(
      'pick a 100×80 image',
      async (page) => ({
        name: 'small.png',
        mimeType: 'image/png',
        buffer: await drawnImage(page, { width: 100, height: 80 }),
      }),
      (page) => cropDialog(page).waitFor(),
    ),
    act('press Usar recorte', async ({ page }) => {
      await cropDialog(page)
        .getByRole('button', { name: 'Usar recorte' })
        .click();
      await page
        .getByText('A imagem é pequena demais', { exact: false })
        .waitFor();
    }),
  ],
});
