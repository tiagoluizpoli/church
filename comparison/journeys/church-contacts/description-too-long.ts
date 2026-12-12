import { contactRow, openIdentity, saveRefused } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.description-too-long`: an 81-character description is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('type an 81-character description', ({ page }) =>
      contactRow(page, 1)
        .getByRole('textbox', { name: 'Descrição' })
        .fill('S'.repeat(81)),
    ),
    saveRefused(),
  ],
});
