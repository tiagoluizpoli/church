import { openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.sections.collapsed`: “Recolher tudo” folds every section. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('press Recolher tudo', ({ page }) =>
      page.getByRole('button', { name: 'Recolher tudo' }).click(),
    ),
    act('open Informações and break the name', async ({ page }) => {
      await page.getByRole('button', { name: 'Informações' }).click();
      await page.getByRole('textbox', { name: 'Nome da igreja' }).fill('I');
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page
        .getByText('Nada foi salvo', { exact: false })
        .first()
        .waitFor();
    }),
    act('fold Informações with its error', ({ page }) =>
      page.getByRole('button', { name: /^Informações/ }).click(),
    ),
    act('press Expandir tudo', ({ page }) =>
      page.getByRole('button', { name: 'Expandir tudo' }).click(),
    ),
  ],
});
