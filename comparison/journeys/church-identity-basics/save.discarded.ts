import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.save.discarded`: “Descartar” brings back what is saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Nome da igreja', 'I'),
    fillField('Site', 'http://igreja-semente.test'),
    act('try to save', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page
        .getByText('Nada foi salvo', { exact: false })
        .first()
        .waitFor();
    }),
    act('press Descartar', async ({ page }) => {
      await page.getByRole('button', { name: 'Descartar' }).click();
      await page
        .getByText('Alterações não salvas')
        .waitFor({ state: 'detached' });
    }),
  ],
});
