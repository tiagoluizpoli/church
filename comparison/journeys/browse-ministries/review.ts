import { makeKidsBlockNeedReview } from '../_usual-setup';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.review`: the tinted Kids row's ⋯ opens its Configuração padrão. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('make a Kids block need review', ({ api }) =>
      makeKidsBlockNeedReview(api),
    ),
    navigate('/app/ministries'),
    act("open Kids' ⋯ menu", ({ page }) =>
      page
        .getByRole('row', { name: /^Kids/ })
        .getByRole('button')
        .last()
        .click(),
    ),
    act('choose Revisar a configuração padrão de Kids', async ({ page }) => {
      await page
        .getByRole('menuitem', {
          name: 'Revisar a configuração padrão de Kids',
        })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/usual-setup'));
      await page
        .getByRole('row', { name: /^Culto 10:30/ })
        .getByText('Precisa de revisão')
        .waitFor();
    }),
  ],
});
