import {
  fillField,
  openIdentity,
  reload,
  saveChanges,
} from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.website.cleared`: the website emptied and saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Site', '', 'empty the Site field'),
    saveChanges(),
    reload(),
  ],
});
