import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.detail.revoked`: a revoked invitation, read-only. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/people/invitations?status=closed', 'open Convites'),
    act('open larissa.prado@convidados.test', async ({ page }) => {
      await page
        .getByRole('link', {
          name: 'Ver o convite para larissa.prado@convidados.test',
        })
        .click();
      await page.waitForURL((url) => url.pathname.split('/').length > 5);
    }),
  ],
});
