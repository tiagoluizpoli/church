import { memberAction, openMembers } from '../_members';
import { confirmWithToast, dialogOf } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-member.removed`: a leader removes a Volunteer, with a message. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMembers('Kids'),
    memberAction('Beatriz Ferreira', 'Remover do ministério'),
    act('write a message', ({ page }) =>
      dialogOf(page)
        .getByRole('textbox', { name: 'Mensagem (opcional)' })
        .fill('Obrigada por servir no Kids!'),
    ),
    confirmWithToast('Remover', 'Beatriz Ferreira não faz mais parte de Kids.'),
  ],
});
