import { chooseLeader, openAddDialog } from '../_add-dialog';
import { createMinistry, openPerson, pickFilter } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.ministry-without-roles`: only a leader can be added. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('create the Ministry Louvor, with no Roles', async ({ api }) => {
      await createMinistry(api, 'Louvor');
    }),
    openPerson('Rafael Moura'),
    openAddDialog(),
    act('pick Louvor', async ({ page }) => {
      await pickFilter(page, 'Ministério', 'Louvor');
      await page
        .getByText(
          'Este ministério ainda não tem funções. Crie as funções em Estrutura.',
        )
        .waitFor();
    }),
    chooseLeader(),
  ],
});
