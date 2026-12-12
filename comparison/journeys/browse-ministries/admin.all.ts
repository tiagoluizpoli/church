import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.admin.all`: every active Ministry, with the Church's counts. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/app/ministries')],
});
