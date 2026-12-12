import { defineJourney, navigate } from '@/journey';

/** Leaf `create-ministry.not-offered`: a Ministry leader gets no Novo ministério. */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/app/ministries')],
});
