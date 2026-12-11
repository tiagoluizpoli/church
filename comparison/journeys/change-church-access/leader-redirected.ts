import { openPeople } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `change-church-access.leader-redirected`: a Kids member’s Acesso link lands on Ministérios. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openPeople(),
    act('open Alice Dias’s Acesso link', async ({ open, page }) => {
      await page
        .getByRole('searchbox', { name: 'Nome ou e-mail' })
        .fill('Alice Dias');
      await page.getByRole('link', { name: 'Ver Alice Dias' }).click();
      await page.waitForURL((url) =>
        /\/app\/people\/[0-9a-f-]{36}$/.test(url.pathname),
      );
      const person = new URL(page.url()).pathname;
      await open(`${person}/access`);
      await page.waitForURL((url) => url.pathname === person);
    }),
  ],
});
