import { addMember, openPerson, SEED_MEMBER, toastCloses } from '../_people';
import { chooseRowAction, dialogOf } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.removed.out-of-reach`: then the person is gone. */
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
    openPerson('Alice Martins'),
    chooseRowAction('Kids', 'Remover do ministério'),
    act('press Remover', async ({ page }) => {
      await dialogOf(page)
        .getByRole('button', { name: 'Remover', exact: true })
        .click();
      await toastCloses(page, 'Alice Martins não faz mais parte de Kids.');
      await page.getByText('Este membro não foi encontrado.').waitFor();
    }),
  ],
});
