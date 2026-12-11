import { openAddPerson, openMembers } from '../_members';
import { createMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.admin.no-roles`: a Volunteer cannot join a Ministry with no Role. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('create the Ministry Louvor', async ({ api }) => {
      await createMinistry(api, 'Louvor');
    }),
    openMembers('Louvor'),
    openAddPerson(),
    act('pick Alice Martins', async ({ page }) => {
      const dialog = page.getByRole('dialog');
      await dialog
        .getByRole('searchbox', { name: 'Quem entra' })
        .fill('Alice Martins');
      await dialog.getByRole('radio', { name: /^Alice Martins / }).check();
      await dialog
        .getByText(
          'Este ministério ainda não tem funções. Crie as funções em Estrutura.',
        )
        .waitFor();
    }),
  ],
});
