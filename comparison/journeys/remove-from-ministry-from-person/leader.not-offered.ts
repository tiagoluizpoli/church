import { openMinistryRowMenu, openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.leader.not-offered`: no Remover on leader rows. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openPerson('Otávio Guimarães', 'open another leader'),
    openPerson('Natália Viana', 'open her own page'),
    act('open her own Kids menu', ({ page }) =>
      openMinistryRowMenu(page, 'Kids'),
    ),
  ],
});
