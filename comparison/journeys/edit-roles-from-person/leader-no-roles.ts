import { addMember, openPerson, shownMemberId } from '../_people';
import { chooseRowAction, confirmWithToast, setRole } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.leader-no-roles`: a leader row may keep no Role. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    // Setup: Rafael leads Recepção with its one Role; nothing is scheduled there.
    act('make him a Recepção leader and reload', async ({ api, page }) => {
      await addMember(api, {
        memberId: shownMemberId(page),
        ministry: 'Recepção',
        level: 'leader',
        roles: ['Recepcionista'],
      });
      await page.reload();
      await page.getByRole('row', { name: 'Recepção' }).waitFor();
    }),
    chooseRowAction('Recepção', 'Editar funções'),
    setRole('Recepcionista', false),
    confirmWithToast(
      'Salvar funções',
      'As funções de Rafael Moura foram salvas.',
    ),
  ],
});
