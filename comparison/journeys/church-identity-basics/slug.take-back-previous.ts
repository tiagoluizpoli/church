import { fillField, openIdentity } from '../_shared/identity';
import { toastCameAndWent } from '../_shared/toasts';
import { act, defineJourney, navigate } from '@/journey';

const confirmSave = (name: string) =>
  act(name, async ({ page }) => {
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await page.getByRole('button', { name: 'Mudar o link' }).click();
    await toastCameAndWent(page, 'Configurações salvas');
  });

/** Leaf `church-identity-basics.slug.take-back-previous`: the Church takes its old link back. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    // Setup: give the Church another link, so igreja-semente becomes an old one.
    fillField('Link da igreja', 'semente-campinas'),
    confirmSave('save the other link'),
    fillField('Link da igreja', 'igreja-semente', 'type the old link back'),
    confirmSave('save the old link'),
    navigate('/igreja-semente', 'open the link taken back'),
    act('open the link it had until now', async ({ open, page }) => {
      await open('/semente-campinas');
      await page.waitForURL((url) => url.pathname === '/igreja-semente');
    }),
  ],
});
