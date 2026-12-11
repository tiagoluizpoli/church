import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.website.not-https`: an http:// address is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Site', 'http://igreja-semente.test'),
    saveRefused(),
  ],
});
