import { openSchedule } from '../_lib/schedules';
import { confirmAsk, openAsk, openDecember } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.without-deadline`: asked with no Deadline; the meter counts only. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open Pedir disponibilidade', ({ page }) => openAsk(page)),
    act('ask without a Deadline', (context) => confirmAsk(context)),
    act('open Montar escala', (context) =>
      openSchedule(context, {
        ministry: 'Kids',
        cycle: 'Dezembro 2026',
        screen: 'assign',
      }),
    ),
  ],
});
