import {
  cropDialog,
  drawnImage,
  openIdentity,
  pickLogo,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.crop-transparent`: “Fundo” for an image with transparency. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    pickLogo(
      'pick a transparent image',
      async (page) => ({
        name: 'transparent.png',
        mimeType: 'image/png',
        buffer: await drawnImage(page, {
          width: 400,
          height: 300,
          transparent: true,
        }),
      }),
      (page) =>
        cropDialog(page)
          .getByText('A imagem tem partes transparentes', { exact: false })
          .waitFor(),
    ),
    act('choose Branco', ({ page }) =>
      cropDialog(page).getByRole('radio', { name: 'Branco' }).click(),
    ),
    act('choose Cor da igreja', ({ page }) =>
      cropDialog(page).getByRole('radio', { name: 'Cor da igreja' }).click(),
    ),
  ],
});
