import type { Page } from '@playwright/test';
import { assignmentsOf, openSchedule } from '../_lib/schedules';
import type { StepContext } from '@/journey';

/**
 * Exportar on the Schedule board, as the export-schedule journeys (#1564)
 * drive it. Otávio (leader) exports Kids; other Ministries go through the
 * owner. Every step ends once the preview and the footer's summary rest.
 */

/** The seed's published Kids Schedule every journey without setup exports. */
export const KIDS_JANUARY = { ministry: 'Kids', cycle: 'Janeiro 2027' };

/** The preview's pause before following a change (EXPORT_PREVIEW_PAUSE_MS), plus room. */
const PREVIEW_PAUSE_MS = 800;
/**
 * The preview renders on the page's thread and stalls it on a busy machine.
 * Distinct values, so a timeout names the wait.
 */
export const ACTION_TIMEOUT_MS = 30_000;
const CALENDAR_TIMEOUT_MS = 35_000;
const TOOLTIP_TIMEOUT_MS = 40_000;

export function exportDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Exportar escala' });
}

/** Waits until the dialog's preview and summary match its settings. */
export async function exportSettled(page: Page) {
  const dialog = exportDialog(page);
  await page.waitForTimeout(PREVIEW_PAUSE_MS);
  await dialog
    .getByText('Gerando a prévia…')
    .first()
    .waitFor({ state: 'detached', timeout: 60_000 });
  await dialog
    .locator('section[aria-busy="true"]')
    .waitFor({ state: 'detached', timeout: 60_000 });
  await dialog.locator('[data-export-summary]').waitFor({ timeout: 60_000 });
  // The files are fetched once the preview rests; Baixar waits for them.
  await dialog
    .locator('button:not([disabled])')
    .filter({ hasText: /^Baixar/ })
    .first()
    .waitFor({ timeout: 60_000 });
  await clearHover(page);
}

/** Moves the pointer off any tooltip, so the capture holds none. */
export async function clearHover(page: Page) {
  await page.mouse.move(1, 1);
  await page
    .locator('[data-slot="tooltip-content"]')
    .first()
    .waitFor({ state: 'hidden', timeout: TOOLTIP_TIMEOUT_MS });
}

/** Opens a Schedule's board (Kids · Janeiro 2027 unless named). */
export async function openBoard(
  context: StepContext,
  schedule: { ministry: string; cycle: string } = KIDS_JANUARY,
) {
  await openSchedule(context, { ...schedule, screen: 'assign' });
  await context.page
    .getByRole('button', { name: 'Exportar', exact: true })
    .waitFor({ timeout: ACTION_TIMEOUT_MS });
}

/** Presses Exportar on the board's work bar and waits for the preview. */
export async function openExport(page: Page) {
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  await exportDialog(page).waitFor({ timeout: ACTION_TIMEOUT_MS });
  await exportSettled(page);
}

/** Picks an option of one of the dialog's selects (Datas, Separar, Nomes, Arquivo). */
export async function choose(
  page: Page,
  label: string,
  option: string | RegExp,
) {
  const combobox = exportDialog(page).getByRole('combobox', { name: label });
  // The list can close under a re-render (the file counts arrive after the
  // preview): open it again and retry.
  for (let attempt = 1; ; attempt += 1) {
    if (!(await page.getByRole('listbox').isVisible()))
      await combobox.click({ timeout: ACTION_TIMEOUT_MS });
    try {
      await page
        .getByRole('option', { name: option })
        .click({ timeout: 10_000 });
      break;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
  await exportSettled(page);
}

/** Chooses a Layout tile. */
export async function chooseLayout(page: Page, layout: string) {
  await exportDialog(page)
    .getByRole('radio', { name: layout })
    .click({ timeout: ACTION_TIMEOUT_MS });
  await exportSettled(page);
}

/** Chooses how one split level comes out (Juntas, Por imagem, Por arquivo). */
export async function choosePer(page: Page, level: string, per: string) {
  await exportDialog(page)
    .getByRole('radiogroup', { name: `Como sai cada ${level}` })
    .getByRole('radio', { name: per })
    .click({ timeout: ACTION_TIMEOUT_MS });
  await exportSettled(page);
}

/**
 * Presses a download button. One file saves and closes Exportar; several
 * ask first, and `several` answers ("Um arquivo .zip" by default).
 */
export async function download(
  page: Page,
  button: string,
  several = 'Um arquivo .zip',
) {
  const dialog = exportDialog(page);
  await dialog
    .getByRole('button', { name: button, exact: true })
    .click({ timeout: ACTION_TIMEOUT_MS });
  const choice = page.getByRole('alertdialog');
  // The loser of the race times out later: its rejection is dropped.
  const quiet = (wait: Promise<void>) => wait.catch(() => undefined);
  await Promise.race([
    quiet(choice.waitFor({ timeout: 60_000 })),
    quiet(dialog.waitFor({ state: 'detached', timeout: 60_000 })),
  ]);
  if (await choice.isVisible()) {
    await choice.getByRole('button', { name: several }).click();
  }
  await dialog.waitFor({ state: 'detached', timeout: 60_000 });
}

/**
 * Takes everyone off a Schedule's earliest Shift (a ChurchAdmin signed in):
 * a served time block with nobody placed.
 */
export async function emptyFirstShift(
  context: StepContext,
  schedule: { ministry: string; cycle: string },
) {
  const assignments = await assignmentsOf(context, schedule);
  const first = assignments[0]?.shiftId;
  if (!first) throw new Error('nobody is placed');
  for (const { id } of assignments.filter((row) => row.shiftId === first)) {
    await context.api({
      method: 'DELETE',
      path: `/api/v1/assign/assignments/${id}`,
    });
  }
}

/**
 * Cancels Kids · Janeiro 2027's first Event and one time block of a later
 * Event with several, shown to Volunteers or hidden (the owner signs in;
 * leaves the leader signed in).
 */
export async function cancelInJanuary(context: StepContext, hidden: boolean) {
  const events = await context.query(
    `select e.id, e.cycle_id,
       (select b.id from event_time_block b join shift s on s.event_time_block_id = b.id
        where b.event_id = e.id and s.participation_id = p.id
        order by b.start_time limit 1) as block,
       (select count(*)::int from shift s where s.participation_id = p.id) as shifts
     from event e join cycle c on c.id = e.cycle_id
     join ministry_participation p on p.event_id = e.id
     join ministry mi on mi.id = p.ministry_id
     where c.name = 'Janeiro 2027' and mi.name = 'Kids' and e.start > now()
     order by e.start`,
  );
  const [first] = events;
  const several = events.find(
    (row, index) => index > 0 && Number(row.shifts) > 1,
  );
  if (!first || !several) throw new Error('Janeiro 2027 lacks the Events');
  const cycleId = first.cycle_id as string;
  const body = { confirmation: 'cancelar', hidden };
  await context.signIn('church-owner');
  await context.api({
    method: 'POST',
    path: `/api/v1/admin/cycles/${cycleId}/events/${first.id}/cancel`,
    body,
  });
  await context.api({
    method: 'POST',
    path: `/api/v1/admin/cycles/${cycleId}/events/${several.id}/event-time-blocks/${several.block}/cancel`,
    body,
  });
  await context.signIn('leader');
}

/** Picks a day in the De or Até calendar of "Escolher". */
export async function pickDay(
  page: Page,
  side: 'De' | 'Até',
  day: number,
  settle = true,
) {
  await exportDialog(page)
    .getByRole('button', { name: side, exact: true })
    .click({ timeout: ACTION_TIMEOUT_MS });
  const grid = page.getByRole('grid').last();
  await grid.waitFor({ timeout: CALENDAR_TIMEOUT_MS });
  await grid
    .locator('button:not([disabled])')
    .filter({ hasText: new RegExp(`^${day}$`) })
    .first()
    .click({ timeout: ACTION_TIMEOUT_MS });
  // The closed calendar can stay mounted while hidden.
  await grid.waitFor({ state: 'hidden', timeout: CALENDAR_TIMEOUT_MS });
  if (settle) await exportSettled(page);
}
