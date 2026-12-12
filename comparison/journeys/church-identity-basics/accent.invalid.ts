import { fillField, openIdentity, saveRefused } from '../_shared/identity';
import { defineJourney } from '@/journey';

/** Leaf `church-identity-basics.accent.invalid`: a colour code that is not #rrggbb. */
export default defineJourney({
  persona: 'church-owner',
  steps: [openIdentity(), fillField('Código da cor', '#12345'), saveRefused()],
});
