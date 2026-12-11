import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-out.account-menu`: "Sair" from the account menu inside a Church. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app'),
    act('open the account menu', ({ page }) =>
      page.getByRole('button', { name: /^Menu da conta de / }).click(),
    ),
    act('choose Sair', async ({ page }) => {
      await page.getByRole('menuitem', { name: 'Sair' }).click();
      await page.waitForURL((url) => url.pathname === '/login');
    }),
    navigate('/app', 'go back to an app page'),
  ],
});
