import { openPeople } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.no-access`: a plain Church Member gets no Pessoas and no invite. */
export default defineJourney({ persona: 'member', steps: [openPeople()] });
