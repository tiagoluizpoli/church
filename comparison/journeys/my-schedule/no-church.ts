import { defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.no-church`: no Church yet, sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app/my-schedule', 'open Minha escala')],
});
