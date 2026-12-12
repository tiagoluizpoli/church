import { addMember, openPerson, shownMemberId } from '../_people';
import { chooseRowAction, confirmWithToast } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.demote.self`: an admin steps down on her own row. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Sílvia Tavares', 'open her own page'),
    // Setup: Sílvia serves nowhere; make her a Kids leader with a Role.
    act('make herself a Kids leader and reload', async ({ api, page }) => {
      await addMember(api, {
        memberId: shownMemberId(page),
        ministry: 'Kids',
        level: 'leader',
        roles: ['Auxiliar'],
      });
      await page.reload();
      await page.getByRole('row', { name: 'Kids' }).waitFor();
    }),
    chooseRowAction('Kids', 'Tornar voluntário'),
    confirmWithToast('Tornar voluntário', 'Você agora é voluntário em Kids.'),
  ],
});
