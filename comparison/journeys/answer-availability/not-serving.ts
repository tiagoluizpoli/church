import { act, defineJourney, navigate } from '@/journey';

/** Leaf `answer-availability.not-serving`: Sílvia serves in no Ministry, on the list and on a request. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/availability'),
    act("open one of Rafael's requests by its link", async (context) => {
      const rows = await context.query(
        `select ac.id from availability_check ac
         join ministry_membership mm on mm.id = ac.ministry_membership_id
         join volunteer v on v.id = mm.volunteer_id join "user" u on u.id = v.user_id
         join cycle c on c.id = ac.cycle_id
         where u.email = 'rafael.moura@igreja-semente.test' and c.name = 'Fevereiro 2027'`,
      );
      await context.open(`/app/availability/${rows[0]?.id}`);
      await context.page
        .getByText('Você ainda não serve em nenhum ministério.')
        .first()
        .waitFor();
    }),
  ],
});
