import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.load-more`: Carregar mais adds the next people below. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/people'),
    act('press Carregar mais', async ({ page }) => {
      const rows = page.getByRole('grid', { name: 'Pessoas' }).getByRole('row');
      const before = await rows.count();
      await page.getByRole('button', { name: 'Carregar mais' }).click();
      await page.waitForFunction(
        (count) =>
          document.querySelectorAll('[role="grid"] [role="row"]').length >
          count,
        before,
      );
    }),
  ],
});
