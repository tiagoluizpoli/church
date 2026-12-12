import { defineJourney, navigate } from '@/journey';

/** Leaf `notifications.page.empty`: Vitória has no notification in Igreja Semente. */
export default defineJourney({
  persona: 'member',
  steps: [navigate('/app/notifications', 'open the Notifications page')],
});
