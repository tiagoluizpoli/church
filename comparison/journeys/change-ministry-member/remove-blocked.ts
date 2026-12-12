import { memberAction, openMembers } from '../_members';
import { confirmRefused } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.remove-blocked`: Rafael is still scheduled in Kids. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    memberAction('Rafael Moura', 'Remover do ministério'),
    confirmRefused(
      'Remover',
      'Escalas futuras ainda precisam de Rafael Moura neste ministério',
    ),
  ],
});
