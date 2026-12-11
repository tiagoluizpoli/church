import { openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.delete.main-blocked`: the Main Address cannot be deleted. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('point at Excluir Templo', ({ page }) =>
      page
        .getByRole('button', { name: 'Excluir Templo' })
        .hover({ force: true }),
    ),
  ],
});
