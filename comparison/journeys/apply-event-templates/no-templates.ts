import { createTemplate, deleteAllTemplates } from '../_planning/helpers';
import { applyDialog } from './_open';
import { act, defineJourney, wait } from '@/journey';

/**
 * Leaf `apply-event-templates.no-templates`: the Church has no template;
 * "Abrir modelos de evento" opens a new tab, a template is made there and
 * coming back lists it unticked.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...applyDialog((context) => deleteAllTemplates(context)),
    act('press Abrir modelos de evento', async ({ page }) => {
      const [tab] = await Promise.all([
        page.context().waitForEvent('page'),
        page.getByRole('link', { name: 'Abrir modelos de evento' }).click(),
      ]);
      await tab.waitForURL((url) => url.pathname === '/app/event-templates');
      // Left open: closing it mid-journey lets its unload-time session check
      // escape the journey-server reroute, and the shared server clears the cookie.
    }),
    act('create a template in the other tab', (context) =>
      createTemplate(context, {
        name: 'Ensaio',
        weekdays: [6],
        blocks: [{ label: 'Ensaio', startTime: '15:00', endTime: '16:00' }],
      }).then(() => undefined),
    ),
    wait('come back to this tab', async ({ page }) => {
      // The headless page never loses focus; this is what the browser sends on return.
      await page.evaluate(() =>
        window.dispatchEvent(new Event('visibilitychange')),
      );
      await page.getByTestId('apply-template-option').first().waitFor();
    }),
  ],
});
