import { fillField, openIdentity } from '../_shared/identity';
import { toastCameAndWent } from '../_shared/toasts';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-basics.slug.changed`: a free link saved; the old one moves on. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Link da igreja', 'semente-campinas'),
    act('save', ({ page }) =>
      page.getByRole('button', { name: 'Salvar alterações' }).click(),
    ),
    act('press Mudar o link', async ({ page }) => {
      await page.getByRole('button', { name: 'Mudar o link' }).click();
      await toastCameAndWent(page, 'Configurações salvas');
    }),
    navigate('/semente-campinas', 'open the new link'),
    act('open the old link', async ({ open, page }) => {
      await open('/igreja-semente');
      await page.waitForURL((url) => url.pathname === '/semente-campinas');
    }),
  ],
});
