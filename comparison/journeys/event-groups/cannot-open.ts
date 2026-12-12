import { listedMinistryId } from '../_people';
import { perSide, setup } from '../_planning/helpers';
import { act, defineJourney, signInAs } from '@/journey';

const kids = perSide<string>();

/** Leaf `event-groups.cannot-open`: a Volunteer opens Kids' Grupos de eventos. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('find Kids', kids, (context) =>
      listedMinistryId(context.api, 'Kids'),
    ),
    signInAs('volunteer'),
    act('open Kids Grupos de eventos', async ({ open, side }) => {
      await open(`/app/ministries/${kids.get(side)}/event-groups`);
    }),
  ],
});
