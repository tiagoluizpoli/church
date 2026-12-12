import { waitForInbox } from '../_lib/notifications';
import { addToMinistry, personaEmail, waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `notifications.page.expand-added-links`: Sílvia is added to Kids, which
 * asks for Fevereiro 2027 and has published Schedules; the notice's details
 * list both, and a line opens its page.
 */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('the owner adds Sílvia to Kids', async (context) => {
      await context.signIn('church-owner');
      await addToMinistry(context, {
        email: personaEmail('church-admin'),
        ministry: 'Kids',
        roles: ['Auxiliar'],
      });
      await waitForOutbox(context);
      await context.signIn('church-admin');
      await context.open('/app/notifications');
      await waitForInbox(context.page);
    }),
    act('press Ver detalhes', async ({ page }) => {
      await page.getByRole('button', { name: 'Ver detalhes' }).first().click();
      await page
        .getByRole('link', { name: /^Responda sua disponibilidade/ })
        .waitFor();
    }),
    act('open the availability line', async ({ page }) => {
      await page
        .getByRole('link', { name: /^Responda sua disponibilidade/ })
        .click();
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/availability/'),
      );
    }),
  ],
});
