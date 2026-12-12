import { signInAsColheitaAdmin } from '../_lib/invitations';
import { openList } from './_list';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `browse-schedules.empty`: Igreja Colheita has sent no Cycle, so its
 * ChurchAdmin's list is empty (no persona's Church lacks Cycles).
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("sign in as Igreja Colheita's admin", (context) =>
      signInAsColheitaAdmin(context),
    ),
    openList(),
  ],
});
