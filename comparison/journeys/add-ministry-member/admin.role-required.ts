import { openAddPerson, openMembers, pickCandidate } from '../_members';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.admin.role-required`: Voluntário with no Role stays disabled. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    pickCandidate('Alice Martins'),
    act('see the button disabled', async ({ page }) => {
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
