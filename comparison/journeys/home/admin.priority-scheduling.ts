import { defineJourney, navigate } from '@/journey';

/** Leaf `home.admin.priority-scheduling`: the focus Cycle's staffing gap leads, in Liderança, across all Ministries. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/app', 'open Home')],
});
