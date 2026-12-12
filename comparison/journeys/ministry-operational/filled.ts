import { openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-operational.filled`: Setores and Funções panels, each row with ⋯. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMinistry('Kids'),
    act('open the Maternal menu', ({ page }) =>
      page
        .getByRole('button', { name: 'Ações de Maternal', exact: true })
        .click(),
    ),
  ],
});
