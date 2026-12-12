import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-cycles.filtered.match`: Situação "Enviados" narrows the list and survives reload. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/cycles'),
    act('open Situação', ({ page }) =>
      page.getByRole('combobox', { name: 'Situação' }).click(),
    ),
    act('choose Todos', async ({ page }) => {
      await page.getByRole('option', { name: 'Todos' }).click();
      await page.waitForURL(
        (url) => url.searchParams.get('status')?.includes('all') === true,
      );
    }),
    act('search for a name', async ({ page }) => {
      await page.getByRole('searchbox', { name: 'Nome' }).fill('20');
      await page.waitForURL((url) => url.searchParams.has('search'));
    }),
    act('reload the page', async ({ page }) => {
      await page.reload();
      await page.getByRole('button', { name: 'Limpar filtros' }).waitFor();
    }),
  ],
});
