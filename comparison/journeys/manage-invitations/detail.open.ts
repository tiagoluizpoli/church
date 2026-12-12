import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.detail.open`: a Pendente invitation and its facts. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app/people/invitations', 'open Convites'),
    act('open bruna.campos@convidados.test', async ({ page }) => {
      await page
        .getByRole('link', {
          name: 'Ver o convite para bruna.campos@convidados.test',
        })
        .click();
      await page.waitForURL((url) => url.pathname.split('/').length > 5);
    }),
  ],
});
