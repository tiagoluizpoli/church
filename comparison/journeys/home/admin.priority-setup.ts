import { churchId } from '../_lib/churches';
import { signInAsColheitaAdmin } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.admin.priority-setup`: Igreja Colheita has never sent a Cycle.
 * Its admin makes Helena an Administrador there; Helena opens it.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act(
      "Igreja Colheita's admin makes Helena an Administrador",
      async (context) => {
        await signInAsColheitaAdmin(context);
        const rows = await context.query(
          `select m.id from member m join "user" u on u.id = m.user_id
         join organization o on o.id = m.organization_id
         where u.email = 'helena.duarte@igreja-semente.test' and o.slug = 'igreja-colheita'`,
        );
        await context.api({
          method: 'PATCH',
          path: `/api/v1/people/${rows[0]?.id}/church-access`,
          body: { accessLevel: 'admin' },
        });
        await context.signIn('church-owner');
      },
    ),
    act('open Igreja Colheita', async (context) => {
      await context.api({
        method: 'POST',
        path: '/api/v1/active-church/select',
        body: { churchId: await churchId(context, 'igreja-colheita') },
      });
      await context.open('/app');
    }),
    act('press Ver os passos', async ({ page }) => {
      await page
        .getByRole('region', { name: 'Agora' })
        .getByRole('link', { name: 'Ver os passos' })
        .click();
      await page.waitForURL((url) => url.hash === '#home-setup');
    }),
  ],
});
