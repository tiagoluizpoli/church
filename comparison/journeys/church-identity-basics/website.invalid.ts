import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.website.invalid`: not a web address, then one too long. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Site', 'igreja semente'),
    saveRefused('save the address with a space'),
    fillField('Site', `https://igreja-semente.test/${'a'.repeat(2030)}`),
    saveRefused('save the long address'),
  ],
});
