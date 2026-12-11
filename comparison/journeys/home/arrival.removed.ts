import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `home.arrival.removed`: Home names the Church you were removed from,
 * again on a reload. No screen or API removes a Church Membership, so the
 * journey opens the address the app redirects to after a removal
 * (`?removedFrom=`), which is what keeps the notice.
 */
export default defineJourney({
  persona: 'member',
  steps: [
    navigate(
      `/app?removedFrom=${encodeURIComponent('Igreja Colheita')}`,
      'arrive after a removal',
    ),
    act('reload the page', ({ page }) =>
      page.reload({ waitUntil: 'load' }).then(() => undefined),
    ),
  ],
});
