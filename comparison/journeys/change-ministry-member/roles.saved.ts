import { memberAction, openMembers } from '../_members';
import { confirmWithToast, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.roles.saved`: a leader gives a Volunteer a second Role. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openMembers('Kids'),
    memberAction('Beatriz Ferreira', 'Editar funções'),
    setRole('Líder', true),
    confirmWithToast(
      'Salvar funções',
      'As funções de Beatriz Ferreira foram salvas.',
    ),
  ],
});
