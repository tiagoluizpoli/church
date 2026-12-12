import { openInvitations } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `manage-invitations.no-access`: a Volunteer is refused. */
export default defineJourney({
  persona: 'volunteer',
  steps: [openInvitations()],
});
