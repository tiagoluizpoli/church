import {
  cropDialog,
  drawnImage,
  openIdentity,
  pickLogo,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.crop-whole`: “Mostrar o logo inteiro” adds bands. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    pickLogo(
      'pick a wide image',
      async (page) => ({
        name: 'wide.png',
        mimeType: 'image/png',
        buffer: await drawnImage(page, { width: 800, height: 300 }),
      }),
      (page) => cropDialog(page).waitFor(),
    ),
    act('turn on Mostrar o logo inteiro', async ({ page }) => {
      await cropDialog(page)
        .getByRole('switch', { name: 'Mostrar o logo inteiro' })
        .click();
      await cropDialog(page)
        .getByText('As faixas aparecem', { exact: false })
        .waitFor();
    }),
  ],
});
