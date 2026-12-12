import { membersShown, openMembers } from '../_members';
import { UNKNOWN_ID } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-members.stale-role-filter`: an unknown Role filter is dropped. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    act('open a link with an unknown Role', async ({ open, page }) => {
      await open(`${new URL(page.url()).pathname}?roleId=${UNKNOWN_ID}`);
      await membersShown(page);
    }),
  ],
});
