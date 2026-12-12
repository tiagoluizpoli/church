import { memberAction, openMembers } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-member.leader.no-actions`: nothing to do on another leader. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMembers('Kids'),
    memberAction('Otávio Guimarães'),
    act('see Nenhuma ação disponível', ({ page }) =>
      page.getByText('Nenhuma ação disponível').waitFor(),
    ),
  ],
});
