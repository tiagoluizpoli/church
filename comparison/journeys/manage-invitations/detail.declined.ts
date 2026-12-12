import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.detail.declined`: a declined invitation, read-only. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/people/invitations?status=closed', 'open Convites'),
    act('open otavio.reis@convidados.test', async ({ page }) => {
      await page
        .getByRole('link', {
          name: 'Ver o convite para otavio.reis@convidados.test',
        })
        .click();
      await page.waitForURL((url) => url.pathname.split('/').length > 5);
    }),
  ],
});
