import { openIdentity, saveChanges } from '../_shared/identity';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `church-addresses.reordered`: Salão anexo moved down, kept after a reload. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('move Salão anexo down', ({ page }) =>
      page.getByRole('button', { name: 'Descer Salão anexo' }).click(),
    ),
    saveChanges(),
    navigate('/app/church-identity', 'open the screen again'),
  ],
});
