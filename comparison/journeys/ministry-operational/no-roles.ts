import { createMinistry, openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-operational.no-roles`: a new Ministry has no Role yet. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('create the Ministry Louvor', async ({ api }) => {
      await createMinistry(api, 'Louvor');
    }),
    openMinistry('Louvor'),
  ],
});
