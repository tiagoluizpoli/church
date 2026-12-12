import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-legal-profile.name-too-long`: a 151-character razão social is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Razão social', 'R'.repeat(151)),
    saveRefused(),
  ],
});
