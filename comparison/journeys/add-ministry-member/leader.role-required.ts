import { openAddPerson, openMembers, pickCandidate } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.leader.role-required`: no Role keeps the button disabled. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    act('pick Alice Martins and see the button disabled', async (context) => {
      await pickCandidate('Alice Martins').run(context);
      const { page } = context;
      await page
        .getByRole('dialog')
        .getByText('Marque pelo menos uma função.')
        .waitFor();
      const add = page
        .getByRole('dialog')
        .getByRole('button', { name: 'Adicionar Alice Martins' });
      if (await add.isEnabled()) throw new Error('Adicionar is enabled');
    }),
  ],
});
