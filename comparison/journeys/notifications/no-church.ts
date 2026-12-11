import { defineJourney, navigate } from '@/journey';

/** Leaf `notifications.no-church`: no Church yet, sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app/notifications', 'open the Notifications page')],
});
