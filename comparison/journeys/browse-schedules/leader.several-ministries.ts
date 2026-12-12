import { markEndedCycles } from '../_lib/schedules';
import { addToMinistry, personaEmail } from '../_lib/scheduling';
import { openList } from './_list';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `browse-schedules.leader.several-ministries`: a leader of Kids and Projeção sees both. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act('make the Kids leader a Projeção leader too', (context) =>
      addToMinistry(context, {
        email: personaEmail('leader'),
        ministry: 'Projeção',
        level: 'leader',
        roles: ['Operador de Projeção'],
      }),
    ),
    signInAs('leader'),
    openList(),
    act('open the Ministério filter', async ({ page }) => {
      await page.getByRole('combobox', { name: 'Ministério' }).click();
      await page.getByRole('option', { name: 'Projeção' }).waitFor();
    }),
  ],
});
