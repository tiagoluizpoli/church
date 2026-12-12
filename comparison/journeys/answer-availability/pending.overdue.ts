import {
  askRafael,
  liveTomorrow,
  NEXT_CYCLE,
  openCheck,
  sendAnswer,
} from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.pending.overdue`: the Deadline passed yesterday; sending still works. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act(
      'Intercessão asks Rafael, due today, seen tomorrow; open it',
      async (context) => {
        await askRafael(context, {
          ministry: 'Intercessão',
          deadlineDays: 0,
          cycle: NEXT_CYCLE,
        });
        await liveTomorrow(context.page);
        await openCheck(context, {
          ministry: 'Intercessão',
          cycle: NEXT_CYCLE,
        });
        await context.page
          .getByText('Você ainda pode enviar sua resposta.')
          .first()
          .waitFor();
      },
    ),
    act('press Enviar resposta', ({ page }) => sendAnswer(page)),
  ],
});
