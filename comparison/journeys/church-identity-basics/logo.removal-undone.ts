import { openIdentity } from '../_shared/identity';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `church-identity-basics.logo.removal-undone`: “Desfazer” puts the logo back. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('press Remover and then Desfazer', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover', exact: true }).click();
      await page.getByRole('button', { name: 'Desfazer' }).click();
      await page.getByRole('button', { name: 'Trocar' }).waitFor();
    }),
    wait('the message closes', ({ page }) =>
      page.getByText('Logo removido').first().waitFor({ state: 'detached' }),
    ),
  ],
});
