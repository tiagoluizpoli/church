import { openMinistryRowMenu, openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `view-person.leader.in-scope`: a Kids leader sees only Kids, and only their actions. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    // A Church admin who serves in Kids too: no Acesso chip, no Acesso tab.
    openPerson('Helena Duarte'),
    openPerson('Beatriz Ferreira'),
    act("open Beatriz Ferreira's Kids menu", ({ page }) =>
      openMinistryRowMenu(page, 'Kids'),
    ),
    openPerson('Natália Viana', 'open her own page'),
    act('open her own Kids menu', ({ page }) =>
      openMinistryRowMenu(page, 'Kids'),
    ),
    openPerson('Otávio Guimarães', 'open another leader'),
  ],
});
