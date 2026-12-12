import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.name.refused`: a one-letter name is refused on save. */
export default defineJourney({
  persona: 'church-admin',
  steps: [openIdentity(), fillField('Nome da igreja', 'I'), saveRefused()],
});
