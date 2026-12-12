import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-legal-profile.one-missing`: a razão social without CNPJ is refused. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('CNPJ', '', 'empty the CNPJ'),
    saveRefused(),
  ],
});
