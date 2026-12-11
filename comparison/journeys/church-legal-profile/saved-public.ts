import {
  fillField,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-legal-profile.saved-public`: new razão social and CNPJ, public. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Razão social', 'Igreja Evangélica Semente'),
    fillField('CNPJ', '11.444.777/0001-61'),
    saveChanges(),
    openPublicPage(),
  ],
});
