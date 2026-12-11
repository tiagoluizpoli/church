import { act, defineJourney, navigate } from '@/journey';

/** Leaf `app-navigation.account-menu`: the account menu shows name, e-mail and "Sair". */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app', 'open Home'),
    act('open the account menu', async ({ page }) => {
      await page.getByRole('button', { name: /^Menu da conta de / }).click();
      await page.getByRole('menuitem', { name: 'Sair' }).waitFor();
    }),
  ],
});
