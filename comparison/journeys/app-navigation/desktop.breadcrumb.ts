import { act, defineJourney } from '@/journey';

/**
 * Leaf `app-navigation.desktop.breadcrumb`: on a person's page the trail
 * reads "Início › Pessoas › Rafael Moura"; following "Pessoas" goes there.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("open the Volunteer's page", async (context) => {
      const rows = await context.query(
        `select m.id from member m join "user" u on u.id = m.user_id
         join organization o on o.id = m.organization_id
         where u.email = 'rafael.moura@igreja-semente.test' and o.slug = 'igreja-semente'`,
      );
      await context.open(`/app/people/${rows[0]?.id}`);
      await context.page
        .getByRole('navigation', { name: 'Trilha de navegação' })
        .getByText('Rafael Moura')
        .waitFor();
    }),
    act('follow the Pessoas crumb', async ({ page }) => {
      await page
        .getByRole('navigation', { name: 'Trilha de navegação' })
        .getByRole('link', { name: 'Pessoas' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/people');
    }),
    act('follow the Início crumb', async ({ page }) => {
      await page
        .getByRole('navigation', { name: 'Trilha de navegação' })
        .getByRole('link', { name: 'Início' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
