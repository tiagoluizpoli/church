import {
  addToMinistry,
  dayFromToday,
  personaEmail,
  setDeadline,
  waitForOutbox,
} from '../_lib/scheduling';
import type { StepContext } from '@/journey';

/**
 * Gives a persona open availability requests on the focus Cycle: the owner
 * sets the Deadlines of Intercessão and Estacionamento and adds the persona
 * to both (each add asks the newcomer). The persona is signed in again after.
 */
export async function askForAvailability(
  context: StepContext,
  input: {
    persona: string;
    intercessaoDays: number;
    estacionamentoDays: number;
  },
) {
  await context.signIn('church-owner');
  await setDeadline(context, {
    ministry: 'Intercessão',
    answerBy: dayFromToday(input.intercessaoDays),
  });
  await setDeadline(context, {
    ministry: 'Estacionamento',
    answerBy: dayFromToday(input.estacionamentoDays),
  });
  const email = personaEmail(input.persona);
  await addToMinistry(context, {
    email,
    ministry: 'Intercessão',
    roles: ['Intercessor'],
  });
  await addToMinistry(context, {
    email,
    ministry: 'Estacionamento',
    roles: ['Orientador de Estacionamento'],
  });
  await waitForOutbox(context);
  await context.signIn(input.persona);
}
