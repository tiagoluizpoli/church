import { openAddPerson, openMembers } from '../_members';
import {
  addMember,
  createMinistry,
  openPerson,
  shownMemberId,
} from '../_people';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `add-ministry-member.leader.no-roles`: a leader's Ministry with no Role yet. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: a new Ministry Louvor, with no Roles, that Natália leads.
    openPerson('Natália Viana'),
    act('make her leader of a new Ministry Louvor', async ({ api, page }) => {
      await createMinistry(api, 'Louvor');
      await addMember(api, {
        memberId: shownMemberId(page),
        ministry: 'Louvor',
        level: 'leader',
      });
    }),
    signInAs('ministry-admin'),
    openMembers('Louvor'),
    openAddPerson(),
    act('pick Alice Martins', async (context) => {
      const { page } = context;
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
