import { addToMinistry, personaEmail, waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `my-schedule.list.empty-with-schedules`: Sílvia joins Kids, which has
 * published Schedules but none with her: the empty message and "Escalas
 * completas"; one opens.
 */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('Sílvia joins Kids', async (context) => {
      await addToMinistry(context, {
        email: personaEmail('church-admin'),
        ministry: 'Kids',
        roles: ['Auxiliar'],
      });
      await waitForOutbox(context);
      await context.open('/app/my-schedule');
    }),
    act('open a full Schedule', async ({ page }) => {
      await page
        .getByRole('link', { name: /^Kids · / })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname.split('/').length === 5);
    }),
  ],
});
