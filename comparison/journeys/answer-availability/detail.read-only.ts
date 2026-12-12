import { checkLoaded } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `answer-availability.detail.read-only`: Rafael's Kids request of
 * Novembro 2026, a Cycle the server marks ended, reached by its link.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open the Novembro 2026 request by its link', async (context) => {
      const rows = await context.query(
        `select ac.id from availability_check ac
         join ministry_membership mm on mm.id = ac.ministry_membership_id
         join ministry mi on mi.id = mm.ministry_id
         join volunteer v on v.id = mm.volunteer_id join "user" u on u.id = v.user_id
         join cycle c on c.id = ac.cycle_id
         where u.email = 'rafael.moura@igreja-semente.test'
           and mi.name = 'Kids' and c.name = 'Novembro 2026'`,
      );
      await context.open(`/app/availability/${rows[0]?.id}`);
      await checkLoaded(context.page, 'Kids · Novembro 2026');
      await context.page
        .getByText('Esta disponibilidade é somente leitura.')
        .waitFor();
    }),
  ],
});
