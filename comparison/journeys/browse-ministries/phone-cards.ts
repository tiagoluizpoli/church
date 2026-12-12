import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.phone-cards`: on a phone each Ministry is a card. */
export default defineJourney({
  persona: 'church-admin',
  viewport: 'phone',
  steps: [navigate('/app/ministries')],
});
