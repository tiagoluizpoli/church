import { openInvitations } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `manage-invitations.list.leader-filled`: a Kids leader sees only Kids invitations. */
export default defineJourney({ persona: 'leader', steps: [openInvitations()] });
