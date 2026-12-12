import { act, defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.phone.drawer`: "Abrir menu" opens Navegação; picking a page closes it. */
export default defineJourney({
  persona: 'church-owner',
  viewport: 'phone',
  steps: [
    navigate('/app/people'),
    act('tap Abrir menu', async ({ page }) => {
      await page.getByRole('button', { name: 'Abrir menu' }).click();
      await page.getByRole('dialog').waitFor();
    }),
    act('pick Ministérios', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('link', { name: 'Ministérios' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/ministries');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
