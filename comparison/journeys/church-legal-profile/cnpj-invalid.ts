import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-legal-profile.cnpj-invalid`: wrong check digits are refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('CNPJ', '11.222.333/0001-80'),
    saveRefused(),
  ],
});
