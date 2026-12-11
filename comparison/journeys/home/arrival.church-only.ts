import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `home.arrival.church-only`: Home says you joined the Church but not
 * the Ministry, again on a reload. The failed Ministry part cannot be built
 * for a new login, so the journey opens the address the join redirects to.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      `/app?joinedChurch=${encodeURIComponent('Igreja Semente')}&invitedMinistry=Kids`,
      'arrive after joining the Church only',
    ),
    act('reload the page', ({ page }) =>
      page.reload({ waitUntil: 'load' }).then(() => undefined),
    ),
  ],
});
