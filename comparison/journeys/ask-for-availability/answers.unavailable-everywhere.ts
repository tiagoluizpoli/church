import { answerCheck, ownCheck, signInAsUser } from '../_lib/schedules';
import { openAnswers, openKids } from './_ask';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `ask-for-availability.answers.unavailable-everywhere`: the Volunteer cannot serve any Shift. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('the Volunteer answers unavailable everywhere', async (context) => {
      const shifts = await context.query(
        `select s.id from shift s join ministry_participation p on p.id = s.participation_id
         join ministry m on m.id = p.ministry_id join event e on e.id = p.event_id
         join cycle c on c.id = e.cycle_id where m.name = 'Kids' and c.name = 'Fevereiro 2027'
           and m.church_id = (select id from organization where slug = 'igreja-semente')`,
      );
      await signInAsUser(context, 'rafael.moura@igreja-semente.test');
      await answerCheck(context, {
        checkId: await ownCheck(context, {
          ministry: 'Kids',
          cycle: 'Fevereiro 2027',
        }),
        unavailableShiftIds: shifts.map((row) => row.id as string),
      });
    }),
    signInAs('leader'),
    openKids('Fevereiro 2027', 'assign'),
    act('press Ver respostas', ({ page }) => openAnswers(page)),
    act('pick Indisponíveis', async ({ page }) => {
      await page.getByRole('radio', { name: /^Indisponíveis/ }).click();
      await page.getByText('Rafael Moura').first().waitFor();
    }),
  ],
});
