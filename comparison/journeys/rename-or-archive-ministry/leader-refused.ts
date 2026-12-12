import { openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.leader-refused`: no Configurações for a leader. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openMinistry('Kids'),
    act('open the Configurações address', async ({ open, page }) => {
      const { pathname } = new URL(page.url());
      await open(pathname.replace(/\/[^/]+$/, '/settings'));
      await page.getByText('Você não tem acesso a esta página.').waitFor();
    }),
  ],
});
