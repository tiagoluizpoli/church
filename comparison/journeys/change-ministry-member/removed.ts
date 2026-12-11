import { memberAction, openMembers } from '../_members';
import { addMember, SEED_MEMBER } from '../_people';
import { confirmWithToast, dialogOf } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-member.removed`: a leader removes a Volunteer, with a message. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    // Setup: Alice Martins (Intercessão) joins Kids, with nothing scheduled there.
    act('add Alice Martins to Kids', ({ api }) =>
      addMember(api, {
        memberId: SEED_MEMBER.aliceMartins,
        ministry: 'Kids',
        level: 'volunteer',
        roles: ['Auxiliar'],
      }),
    ),
    openMembers('Kids'),
    memberAction('Alice Martins', 'Remover do ministério'),
    act('write a message', ({ page }) =>
      dialogOf(page)
        .getByRole('textbox', { name: 'Mensagem (opcional)' })
        .fill('Obrigada por servir no Kids!'),
    ),
    confirmWithToast('Remover', 'Alice Martins não faz mais parte de Kids.'),
  ],
});
