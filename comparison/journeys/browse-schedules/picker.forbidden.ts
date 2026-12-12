import { cycleId, ministryId, setMinistryAccess } from '../_lib/schedules';
import { personaEmail } from '../_lib/scheduling';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `browse-schedules.picker.forbidden`: a former leader who leads nothing opens the picker. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('make the Kids leader a plain Volunteer', (context) =>
      setMinistryAccess(context, {
        email: personaEmail('leader'),
        ministry: 'Kids',
        level: 'volunteer',
      }),
    ),
    signInAs('leader'),
    act('open the picker for Kids and Projeção', async (context) => {
      const ids = [
        await ministryId(context, 'Kids'),
        await ministryId(context, 'Projeção'),
      ];
      await context.open(
        `/app/schedules?cycleId=${await cycleId(context, 'Fevereiro 2027')}&ministryIds=${ids.join(',')}`,
      );
      await context.page
        .getByText('Você não lidera nenhum ministério nesta igreja.')
        .waitFor();
    }),
  ],
});
