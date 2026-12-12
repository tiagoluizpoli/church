import { openInvitations } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `manage-invitations.list.filtered-empty`: an e-mail nobody was invited with. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openInvitations(),
    act('search an unknown e-mail', async ({ page }) => {
      await page
        .getByRole('searchbox', { name: 'E-mail' })
        .fill('ninguem@convidados.test');
      await page.getByRole('searchbox', { name: 'E-mail' }).press('Enter');
      await page
        .getByText('Nenhum convite corresponde a estes filtros.')
        .waitFor();
    }),
  ],
});
