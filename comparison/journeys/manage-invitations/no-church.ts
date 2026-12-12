import { openInvitations } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `manage-invitations.no-church`: sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [openInvitations()],
});
