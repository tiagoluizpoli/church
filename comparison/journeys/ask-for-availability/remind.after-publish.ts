import {
  fillSchedule,
  publishSchedule,
  removeFirstAssignment,
} from '../_lib/schedules';
import { addToMinistry } from '../_lib/scheduling';
import { openKids, pressRemind } from './_ask';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `ask-for-availability.remind.after-publish`: published with an open spot and a pending newcomer. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act(
      'publish Kids Fevereiro 2027 with an open spot and a newcomer pending',
      async (context) => {
        const schedule = { ministry: 'Kids', cycle: 'Fevereiro 2027' };
        await addToMinistry(context, {
          email: 'silvia.tavares@igreja-semente.test',
          ministry: 'Kids',
          roles: ['Auxiliar'],
        });
        await fillSchedule(context, schedule);
        await removeFirstAssignment(context, schedule);
        await publishSchedule(context, schedule);
      },
    ),
    signInAs('leader'),
    openKids('Fevereiro 2027', 'assign'),
    act('press Lembrar', ({ page }) => pressRemind(page)),
  ],
});
