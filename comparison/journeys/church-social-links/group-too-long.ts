import { openIdentity, saveRefused, socialRow } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.group-too-long`: a 61-character “Pessoa ou ministério” is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('type a 61-character group', ({ page }) =>
      socialRow(page, 1)
        .getByRole('combobox', { name: 'Pessoa ou ministério 1' })
        .fill('G'.repeat(61)),
    ),
    saveRefused(),
  ],
});
