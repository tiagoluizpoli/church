import { addMember, openPerson, SEED_MEMBER } from '../_people';
import {
  chooseRowAction,
  confirmWithToast,
  dialogOf,
} from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.removed`: removed from one Ministry, with a message. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    // Setup: Alice Martins (Intercessão) joins Recepção, with nothing scheduled there.
    act('add Alice Martins to Recepção', ({ api }) =>
      addMember(api, {
        memberId: SEED_MEMBER.aliceMartins,
        ministry: 'Recepção',
        level: 'volunteer',
        roles: ['Recepcionista'],
      }),
    ),
    openPerson('Alice Martins'),
    chooseRowAction('Recepção', 'Remover do ministério'),
    act('write a message', ({ page }) =>
      dialogOf(page)
        .getByRole('textbox', { name: 'Mensagem (opcional)' })
        .fill('Obrigado por servir na Recepção!'),
    ),
    confirmWithToast(
      'Remover',
      'Alice Martins não faz mais parte de Recepção.',
    ),
  ],
});
