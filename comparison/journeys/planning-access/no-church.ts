import { defineJourney, navigate } from '@/journey';

/** Leaf `planning-access.no-church`: a User with no Church opens Cycles. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app/cycles'), navigate('/app/event-templates')],
});
