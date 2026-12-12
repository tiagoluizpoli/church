import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.admin.all`: a Church admin sees every Church Member. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate('/app/people')],
});
