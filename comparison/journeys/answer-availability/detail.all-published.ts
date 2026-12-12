import { openCheck } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.detail.all-published`: Kids · Janeiro 2027 is published on every day. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Kids · Janeiro 2027', async (context) => {
      await openCheck(context, { ministry: 'Kids', cycle: 'Janeiro 2027' });
      await context.page
        .getByText(
          'Turnos com cadeado já estão na escala publicada e não mudam por aqui.',
        )
        .first()
        .waitFor();
    }),
  ],
});
