import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.preview.desktop`: the preview beside the form follows edits. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Nome da igreja', 'Igreja Semente Viva'),
    act('pick Laranja', ({ page }) =>
      page.getByRole('button', { name: 'Laranja' }).click(),
    ),
    act('make the legal details private', ({ page }) =>
      page
        .getByRole('switch', { name: 'Mostrar dados jurídicos ao público' })
        .click(),
    ),
  ],
});
