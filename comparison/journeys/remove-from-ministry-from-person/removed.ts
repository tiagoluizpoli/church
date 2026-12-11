import { openPerson } from '../_people';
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
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Projeção', 'Remover do ministério'),
    act('write a message', ({ page }) =>
      dialogOf(page)
        .getByRole('textbox', { name: 'Mensagem (opcional)' })
        .fill('Obrigado por servir na Projeção!'),
    ),
    confirmWithToast(
      'Remover',
      'Beatriz Ferreira não faz mais parte de Projeção.',
    ),
  ],
});
