import {
  cropDialog,
  drawnImage,
  openIdentity,
  pickLogo,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.crop-cancelled`: “Cancelar” keeps the logo. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    pickLogo(
      'pick an image',
      async (page) => ({
        name: 'logo.png',
        mimeType: 'image/png',
        buffer: await drawnImage(page, { width: 400, height: 300 }),
      }),
      (page) => cropDialog(page).waitFor(),
    ),
    act('press Cancelar', async ({ page }) => {
      await cropDialog(page).getByRole('button', { name: 'Cancelar' }).click();
      await cropDialog(page).waitFor({ state: 'detached' });
    }),
  ],
});
