import type { Page } from '@playwright/test';
import { ownCheck } from '../_lib/schedules';
import {
  addToMinistry,
  dayFromToday,
  personaEmail,
  setDeadline,
  waitForOutbox,
} from '../_lib/scheduling';
import type { StepContext } from '@/journey';

/**
 * Availability requests the answer-availability journeys (#1564) start from.
 * Rafael (volunteer) has only answered Kids requests in the seed; adding him
 * to another Ministry asks him there for Fevereiro 2027, the focus Cycle.
 */

export const FOCUS_CYCLE = 'Fevereiro 2027';

/**
 * The owner (optionally) sets a Ministry's Deadline, `deadlineDays` from
 * today, and adds Rafael to it, which asks him. Leaves Rafael signed in.
 */
export async function askRafael(
  context: StepContext,
  input: { ministry: 'Intercessão' | 'Estacionamento'; deadlineDays?: number },
) {
  await context.signIn('church-owner');
  if (input.deadlineDays !== undefined) {
    await setDeadline(context, {
      ministry: input.ministry,
      answerBy: dayFromToday(input.deadlineDays),
    });
  }
  await addToMinistry(context, {
    email: personaEmail('volunteer'),
    ministry: input.ministry,
    roles: [
      input.ministry === 'Estacionamento'
        ? 'Orientador de Estacionamento'
        : 'Intercessor',
    ],
  });
  await waitForOutbox(context);
  await context.signIn('volunteer');
}

/**
 * Moves this side's browser clock to tomorrow at noon (São Paulo). The API
 * refuses a Deadline already past, so an overdue request is due today and
 * the browser, which decides "Prazo passou", lives a day ahead.
 */
export async function liveTomorrow(page: Page) {
  await page.clock.setSystemTime(`${dayFromToday(1)}T12:00:00-03:00`);
}

/** Waits until the Disponibilidade list (or its empty line) has loaded. */
export async function listLoaded(page: Page) {
  await page
    .getByText('Carregando consultas de disponibilidade…')
    .waitFor({ state: 'detached' });
  await page
    .getByRole('row')
    .nth(1)
    .or(page.getByText('Nada para responder agora.'))
    .first()
    .waitFor();
}

/** Opens the Disponibilidade list and waits for it. */
export async function openList(context: StepContext) {
  await context.open('/app/availability');
  await listLoaded(context.page);
}

/** Waits until a request's page shows its title. */
export async function checkLoaded(page: Page, title: string) {
  await page
    .getByText('Carregando disponibilidade…')
    .waitFor({ state: 'detached' });
  await page.getByRole('heading', { name: title }).first().waitFor();
}

/** Opens the signed-in person's request of a Ministry (on the focus Cycle unless named). */
export async function openCheck(
  context: StepContext,
  input: { ministry: string; cycle?: string },
) {
  const cycle = input.cycle ?? FOCUS_CYCLE;
  const id = await ownCheck(context, { ministry: input.ministry, cycle });
  await context.open(`/app/availability/${id}`);
  await checkLoaded(context.page, `${input.ministry} · ${cycle}`);
}

/** The request's Shift switches, in page order. */
export function shiftSwitch(page: Page, index: number) {
  return page.getByRole('switch', { name: /^Disponibilidade: / }).nth(index);
}

/** Switches the first `count` open Shifts off (unavailable). */
export async function switchOff(page: Page, count: number) {
  for (let index = 0; index < count; index += 1) {
    await shiftSwitch(page, index).click();
  }
  await page.getByText(`Indisponível em ${count} de `).first().waitFor();
}

/** Presses the send button and waits for the list's thank-you line. */
export async function sendAnswer(page: Page, label = 'Enviar resposta') {
  await page.getByRole('button', { name: label, exact: true }).click();
  await answered(page);
}

/** Waits for the list with the thank-you line of a sent answer. */
export async function answered(page: Page) {
  await page.waitForURL((url) => url.pathname === '/app/availability');
  await page.getByText(/foi enviada\. Obrigado!/).waitFor();
  await listLoaded(page);
}

/** Tries to leave for Início with unsent switches: the leave dialog opens. */
export async function tryToLeave(page: Page) {
  await page.getByRole('link', { name: 'Início', exact: true }).first().click();
  await page.getByRole('alertdialog', { name: 'Sair sem enviar?' }).waitFor();
}

/** Opens a fold of days ("Dias que já passaram", "Já publicados"). */
export async function openFold(page: Page, summary: RegExp) {
  await page.locator('summary').filter({ hasText: summary }).click();
  await page.locator('details[open]').filter({ hasText: summary }).waitFor();
}
