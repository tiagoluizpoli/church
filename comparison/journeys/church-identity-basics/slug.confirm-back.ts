import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.slug.confirm-back`: “Voltar” in “Mudar o link da igreja?”. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Link da igreja', 'semente-campinas'),
    act('save', ({ page }) =>
      page.getByRole('button', { name: 'Salvar alterações' }).click(),
    ),
    act('press Voltar', async ({ page }) => {
      await page.getByRole('button', { name: 'Voltar' }).click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
  ],
});
