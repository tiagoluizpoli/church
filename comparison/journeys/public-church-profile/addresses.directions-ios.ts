import { actAsDevice, openedByDevice } from '../_shared/public';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.addresses.directions-ios`: Apple Maps opens with directions. */
export default defineJourney({
  persona: 'signed-out',
  viewport: 'phone',
  steps: [
    actAsDevice('ios'),
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('tap Como chegar on Templo', ({ page }) =>
      openedByDevice(
        page,
        page.getByRole('link', { name: 'Como chegar' }).first(),
      ),
    ),
  ],
});
