import { openChurchMenu } from '../_lib/churches';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `select-church.from-app.stay`: from Pessoas, the lobby's "Voltar para
 * Igreja Semente" and picking the Church you are in both go back to Pessoas.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/people'),
    act('open the Church menu', ({ page }) => openChurchMenu(page)),
    act('choose Abrir lista de igrejas', async ({ page }) => {
      await page
        .getByRole('menuitem', { name: 'Abrir lista de igrejas' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/select-church');
    }),
    act('press Voltar para Igreja Semente', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Voltar para Igreja Semente' })
        .or(page.getByRole('link', { name: 'Voltar para Igreja Semente' }))
        .click();
      await page.waitForURL((url) => url.pathname === '/app/people');
    }),
    act('open the lobby again', async ({ page }) => {
      await openChurchMenu(page);
      await page
        .getByRole('menuitem', { name: 'Abrir lista de igrejas' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/select-church');
    }),
    act('pick Igreja Semente, marked Você está aqui', async ({ page }) => {
      await page
        .getByRole('button', { name: /Você está aqui Igreja Semente/ })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/people');
    }),
  ],
});
