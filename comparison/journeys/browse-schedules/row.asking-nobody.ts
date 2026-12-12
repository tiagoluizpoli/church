import {
  markEndedCycles,
  memberEmails,
  removeFromMinistry,
} from '../_lib/schedules';
import { openList, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.asking-nobody`: everyone asked in Projeção left, "Consultando (0/0…)". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act('remove everyone from Projeção', async (context) => {
      for (const email of await memberEmails(context, {
        ministry: 'Projeção',
      })) {
        await removeFromMinistry(context, { email, ministry: 'Projeção' });
      }
    }),
    openList(),
    act('search Projeção', ({ page }) => search(page, 'Projeção')),
  ],
});
