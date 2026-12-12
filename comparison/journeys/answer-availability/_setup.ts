import type { Page } from '@playwright/test';
import { askAvailability, ownCheck } from '../_lib/schedules';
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
 * A Cycle Kids never asks about. Rafael's answered requests order by state,
 * then Cycle, then id: a new request sent in a Cycle Kids asked about ties
 * with his Kids one and lands above or below it by its random id.
 */
export const NEXT_CYCLE = 'Março 2027';

/** The owner creates a Cycle with the Church's usual Events and sends it; returns its id. */
export async function sendCycle(
  context: StepContext,
  cycle: { name: string; startDate: string; endDate: string },
) {
  const created = await context.api({
    method: 'POST',
    path: '/api/v1/admin/cycles',
    body: cycle,
  });
  const id = created.id as string;
  const templates = await context.query(
    `select t.id from event_template t join organization o on o.id = t.church_id
     where o.slug = 'igreja-semente'`,
  );
  await context.api({
    method: 'POST',
    path: `/api/v1/admin/cycles/${id}/apply-templates`,
    body: { templateIds: templates.map((row) => row.id) },
  });
  await context.api({
    method: 'POST',
    path: `/api/v1/admin/cycles/${id}/send`,
  });
  return id;
}

/** Sends NEXT_CYCLE, the month after the focus Cycle. */
async function sendNextCycle(context: StepContext) {
  const [month] = await context.query(
    `select to_char(c.end_date + 1, 'YYYY-MM-DD') as start,
       to_char(c.end_date + interval '1 month', 'YYYY-MM-DD') as end
     from cycle c join organization o on o.id = c.church_id
     where o.slug = 'igreja-semente' and c.name = $1`,
    [FOCUS_CYCLE],
  );
  if (!month) throw new Error(`no Cycle "${FOCUS_CYCLE}"`);
  await sendCycle(context, {
    name: NEXT_CYCLE,
    startDate: month.start as string,
    endDate: month.end as string,
  });
}

/**
 * The owner (optionally) sets a Ministry's Deadline, `deadlineDays` from
 * today, and adds Rafael to it, which asks him. With `cycle: NEXT_CYCLE` the
 * owner first sends that Cycle and asks the Ministry there. Leaves Rafael
 * signed in.
 */
export async function askRafael(
  context: StepContext,
  input: {
    ministry: 'Intercessão' | 'Estacionamento';
    deadlineDays?: number;
    cycle?: typeof NEXT_CYCLE;
  },
) {
  await context.signIn('church-owner');
  const answerBy =
    input.deadlineDays === undefined
      ? undefined
      : dayFromToday(input.deadlineDays);
  if (input.cycle) {
    await sendNextCycle(context);
    await askAvailability(context, {
      ministry: input.ministry,
      cycle: input.cycle,
      answerBy,
    });
  } else if (answerBy) {
    await setDeadline(context, { ministry: input.ministry, answerBy });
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
