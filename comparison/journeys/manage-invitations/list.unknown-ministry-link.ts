import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.list.unknown-ministry-link`: a well-formed but unknown Ministry id. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate(
      '/app/people/invitations?ministryId=00000000-0000-4000-8000-000000000000',
      'open Convites for an unknown Ministry',
    ),
    act('press Tentar novamente', async ({ page }) => {
      await page.getByRole('button', { name: 'Tentar novamente' }).click();
      await page.getByText('Não foi possível carregar os convites.').waitFor();
    }),
  ],
});
