import { fillField, openIdentity, saveChanges } from '../_shared/identity';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-basics.name.saved`: a valid new name is saved; the link stays. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Nome da igreja', 'Igreja Semente Viva'),
    saveChanges(),
    act('open the Church switcher', ({ page }) =>
      page.getByRole('button', { name: /Trocar de igreja/ }).click(),
    ),
    navigate('/app', 'open Início'),
  ],
});
