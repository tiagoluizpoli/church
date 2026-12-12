import { UNKNOWN_ID } from '../_people';
import { openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.block-gone`: an old link to a Time block that no longer exists. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openUsualSetup('Kids'),
    act('open an old Time block link', async ({ open, page }) => {
      await open(`${new URL(page.url()).pathname}/${UNKNOWN_ID}`);
      await page.getByText('Este horário não existe mais.').waitFor();
    }),
  ],
});
