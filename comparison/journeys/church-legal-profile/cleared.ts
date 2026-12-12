import {
  fillField,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-legal-profile.cleared`: both fields emptied and saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Razão social', '', 'empty the razão social'),
    fillField('CNPJ', '', 'empty the CNPJ'),
    saveChanges(),
    openPublicPage(),
  ],
});
