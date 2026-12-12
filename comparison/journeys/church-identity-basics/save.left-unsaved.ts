import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.save.left-unsaved`: leaving drops unsaved edits, no warning. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Nome da igreja', 'Igreja Semente Viva'),
    act('open Ministérios from the menu', async ({ page }) => {
      await page.getByRole('link', { name: 'Ministérios' }).click();
      await page.getByText('Sair sem salvar?').waitFor();
    }),
    act('press Descartar e sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Descartar e sair' }).click();
      await page.waitForURL((url) => url.pathname === '/app/ministries');
    }),
    act('come back with the browser’s back', async ({ page }) => {
      await page.goBack();
      await page.waitForURL((url) => url.pathname === '/app/church-identity');
    }),
  ],
});
