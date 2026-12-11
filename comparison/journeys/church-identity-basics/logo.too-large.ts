import { openIdentity, pickLogo } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.too-large`: a PNG over 5 MB is refused before sending. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    pickLogo(
      'pick a 6 MB PNG',
      async () => ({
        name: 'logo.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(6 * 1024 * 1024, 1),
      }),
      (page) =>
        page.getByText('A imagem passa de 5 MB', { exact: false }).waitFor(),
    ),
  ],
});
