import { addMember, openPerson, shownMemberId } from '../_people';
import { chooseRowAction, confirmWithToast } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.removed.self`: an admin removes her own row. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Sílvia Tavares', 'open her own page'),
    // Setup: Sílvia serves nowhere; make her a Recepção Volunteer.
    act(
      'make herself a Recepção Volunteer and reload',
      async ({ api, page }) => {
        await addMember(api, {
          memberId: shownMemberId(page),
          ministry: 'Recepção',
          level: 'volunteer',
          roles: ['Recepcionista'],
        });
        await page.reload();
        await page.getByRole('row', { name: 'Recepção' }).waitFor();
      },
    ),
    chooseRowAction('Recepção', 'Remover do ministério'),
    confirmWithToast(
      'Remover',
      'Sílvia Tavares não faz mais parte de Recepção.',
    ),
  ],
});
