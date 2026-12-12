import { now } from '@church/time';
import type { Page } from '@playwright/test';
import { openSchedule, sendCurrentCycle, toastGone } from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { act, type Step, type StepContext } from '@/journey';

/** The owner sends this month's Cycle; then `persona` opens a Ministry's Schedule of it. */
export function openDecember(
  input: {
    persona?: string;
    ministry?: string;
    screen?: 'prepare' | 'assign';
  } = {},
): Step[] {
  const ministry = input.ministry ?? 'Kids';
  return [
    act('send a Cycle for this month', async (context) => {
      await sendCurrentCycle(context);
      await context.signIn(input.persona ?? 'leader');
    }),
    act(`open ${ministry} Dezembro 2026`, (context) =>
      openSchedule(context, {
        ministry,
        cycle: 'Dezembro 2026',
        screen: input.screen,
      }),
    ),
  ];
}

/** Opens a Schedule's Horários or board as the journey's persona. */
export function openKids(cycle: string, screen?: 'prepare' | 'assign'): Step {
  return act(
    `open Kids ${cycle}${screen === 'assign' ? ' Montar escala' : ''}`,
    (context) => openSchedule(context, { ministry: 'Kids', cycle, screen }),
  );
}

/** Opens "Pedir disponibilidade" and waits for its preview. */
export async function openAsk(page: Page) {
  await page.getByRole('button', { name: 'Pedir disponibilidade' }).click();
  await page
    .getByText('Carregando a prévia do pedido…')
    .waitFor({ state: 'detached' });
  await page.getByRole('dialog', { name: 'Pedir disponibilidade' }).waitFor();
}

/** Asks from the open dialog and waits for the toast to come and go. */
export async function confirmAsk(context: StepContext) {
  const { page } = context;
  await page
    .getByRole('dialog', { name: 'Pedir disponibilidade' })
    .getByRole('button', { name: 'Pedir disponibilidade' })
    .click();
  await page.mouse.move(0, 0);
  await page.getByText('Disponibilidade solicitada.').first().waitFor();
  await toastGone(page, 'Disponibilidade solicitada.');
  await waitForOutbox(context);
}

/** Opens "Ver respostas" on the board. */
export async function openAnswers(page: Page) {
  await page.getByRole('button', { name: 'Ver respostas' }).first().click();
  await page
    .getByRole('dialog', { name: 'Respostas' })
    .getByRole('radiogroup')
    .waitFor();
}

/**
 * "Lembrar às HH:MM" names a minute: press only early in a minute, so both
 * sides (pressing in lockstep) name the same one.
 */
export async function pressRemind(context: StepContext) {
  const { page } = context;
  // An Instant is an ISO string: its seconds sit at 17–19.
  while (Number(now().slice(17, 19)) > 40) await page.waitForTimeout(1_000);
  await page
    .getByRole('button', { name: /^Lembrar quem não confirmou/ })
    .first()
    .click();
  await page
    .getByText(/^Lembrete enviado · próximo a partir de/)
    .first()
    .waitFor();
}
