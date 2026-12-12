import { fillFocusSchedule, waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

const MINISTRIES = ['Estacionamento', 'Intercessão', 'Kids', 'Projeção'];

/**
 * Leaf `home.admin.priority-people`: every focus Schedule filled, the first
 * thing waiting is the people without a Ministry.
 */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('fill every focus Schedule', async (context) => {
      for (const ministry of MINISTRIES)
        await fillFocusSchedule(context, ministry);
      await waitForOutbox(context);
      await context.open('/app');
    }),
    act('press Ver pessoas', async ({ page }) => {
      await page
        .getByRole('region', { name: 'Agora' })
        .getByRole('link', { name: 'Ver pessoas' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/people');
    }),
  ],
});
