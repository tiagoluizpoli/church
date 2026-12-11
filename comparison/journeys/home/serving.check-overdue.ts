import { askForAvailability } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.serving.check-overdue`: Intercessão's Deadline passed yesterday
 * unanswered; Estacionamento's request is listed under it.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act(
      'two Ministries ask the Volunteer, one already overdue',
      async (context) => {
        await askForAvailability(context, {
          persona: 'volunteer',
          intercessaoDays: -1,
          estacionamentoDays: 14,
        });
        await context.open('/app');
      },
    ),
    act('press Responder', async ({ page }) => {
      await page
        .getByRole('region', { name: 'Agora' })
        .getByRole('link', { name: 'Responder' })
        .click();
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/availability/'),
      );
    }),
  ],
});
