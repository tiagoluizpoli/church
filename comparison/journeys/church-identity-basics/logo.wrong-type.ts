import { openIdentity, pickLogo } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.wrong-type`: a GIF is refused before sending. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    pickLogo(
      'pick a GIF',
      async () => ({
        name: 'logo.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('GIF89a'),
      }),
      (page) =>
        page.getByText('Formato não aceito', { exact: false }).waitFor(),
    ),
  ],
});
