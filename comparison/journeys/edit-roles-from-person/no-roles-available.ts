import {
  addMember,
  createMinistry,
  openPerson,
  shownMemberId,
} from '../_people';
import { chooseRowAction } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.no-roles-available`: a leader row in a Ministry with no Roles. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    // Setup: a new Ministry with no Roles, which Rafael leads.
    act(
      'make him leader of a new Ministry Louvor and reload',
      async ({ api, page }) => {
        await createMinistry(api, 'Louvor');
        await addMember(api, {
          memberId: shownMemberId(page),
          ministry: 'Louvor',
          level: 'leader',
        });
        await page.reload();
        await page.getByRole('row', { name: 'Louvor' }).waitFor();
      },
    ),
    chooseRowAction('Louvor', 'Editar funções'),
  ],
});
