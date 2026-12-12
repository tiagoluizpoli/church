import { openIdentity, saveChanges } from '../_shared/identity';
import { removeEveryAddress } from './_setup';
import { defineJourney } from '@/journey';

/** Leaf `church-addresses.empty`: the Church has no address (setup deletes the three seeded). */
export default defineJourney({
  persona: 'church-owner',
  steps: [openIdentity(), removeEveryAddress(), saveChanges()],
});
