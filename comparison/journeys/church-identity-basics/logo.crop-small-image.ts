import {
  cropDialog,
  drawnImage,
  openIdentity,
  pickLogo,
} from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.crop-small-image`: a 100×80 image cannot be zoomed. */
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
      (page) =>
        cropDialog(page)
          .getByText('Esta imagem tem só', { exact: false })
          .waitFor(),
    ),
  ],
});
