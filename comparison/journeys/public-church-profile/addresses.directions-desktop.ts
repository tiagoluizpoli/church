import { openedByDevice } from '../_shared/public';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.addresses.directions-desktop`: Google Maps opens with directions. */
export default defineJourney({
  persona: 'signed-out',
  viewport: 'desktop',
  steps: [
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('tap Como chegar on Templo', ({ page }) =>
      openedByDevice(
        page,
        page.getByRole('link', { name: 'Como chegar' }).first(),
      ),
    ),
  ],
});
