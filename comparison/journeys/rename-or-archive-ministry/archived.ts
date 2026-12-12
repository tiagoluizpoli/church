import { createMinistry, openMinistry, toastCloses } from '../_people';
import { openArchive } from './_settings';
import { act, defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.archived`: a Ministry in no upcoming Event is archived. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    // Setup: a new Ministry takes part in no Event yet.
    act('create the Ministry Louvor', async ({ api }) => {
      await createMinistry(api, 'Louvor');
    }),
    openMinistry('Louvor', 'Configurações'),
    openArchive(),
    act('press Arquivar', async ({ page }) => {
      await page.getByRole('button', { name: 'Arquivar', exact: true }).click();
      await toastCloses(page, 'Ministério arquivado.');
      await page.waitForURL((url) => url.pathname === '/app/ministries');
    }),
  ],
});
