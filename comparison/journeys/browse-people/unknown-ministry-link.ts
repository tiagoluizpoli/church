import { peopleListed, pickFilter } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.unknown-ministry-link`: a well-formed but unknown Ministry id. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate(
      '/app/people?ministryId=00000000-0000-4000-8000-000000000000',
      'open a link with an unknown Ministry',
    ),
    act('press Tentar novamente', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Tentar novamente' })
        .first()
        .click();
      await page.getByText('Não foi possível carregar as pessoas.').waitFor();
    }),
    act('pick Todos os ministérios', async ({ page }) => {
      await pickFilter(page, 'Ministério', 'Todos os ministérios');
      await page.waitForURL((url) => !url.searchParams.has('ministryId'));
      await peopleListed(page);
    }),
  ],
});
