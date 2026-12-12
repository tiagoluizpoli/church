import { memberAction, openMembers } from '../_members';
import { refusedUpFront, setRole } from '../_person-actions';
import { defineJourney } from '@/journey';

/** Leaf `change-ministry-member.roles.required`: a Volunteer keeps at least one Role. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    memberAction('Beatriz Ferreira', 'Editar funções'),
    setRole('Auxiliar', false),
    refusedUpFront(
      'Salvar funções',
      'Um voluntário deste ministério precisa manter pelo menos uma função ativa.',
    ),
  ],
});
