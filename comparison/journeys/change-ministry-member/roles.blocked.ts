import { memberAction, openMembers } from '../_members';
import { confirmRefused, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.roles.blocked`: Rafael's upcoming Assignment needs Auxiliar. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMembers('Kids'),
    memberAction('Rafael Moura', 'Editar funções'),
    setRole('Líder', true),
    setRole('Auxiliar', false),
    confirmRefused(
      'Salvar funções',
      'Escalas futuras precisam de uma função que você removeu',
    ),
  ],
});
