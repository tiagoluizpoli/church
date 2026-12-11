import { openIdentity, saveRefused, socialRow } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.too-long`: an 81-character description is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('type an 81-character description', ({ page }) =>
      socialRow(page, 1)
        .getByRole('textbox', { name: 'Descrição 1' })
        .fill('D'.repeat(81)),
    ),
    saveRefused(),
  ],
});
