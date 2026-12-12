import { openIdentity, saveChanges } from '../_shared/identity';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-basics.accent.saved`: a named colour, then “Padrão do app”. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('pick Roxo', ({ page }) =>
      page.getByRole('button', { name: 'Roxo' }).click(),
    ),
    saveChanges('save Roxo'),
    navigate('/igreja-semente', 'open the public page'),
    navigate('/app/church-identity', 'come back to Identidade da igreja'),
    act('pick Padrão do app', ({ page }) =>
      page.getByRole('button', { name: 'Padrão do app' }).click(),
    ),
    saveChanges('save Padrão do app'),
    navigate('/igreja-semente', 'open the public page without colour'),
  ],
});
