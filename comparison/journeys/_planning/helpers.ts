import path from 'node:path';
import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  firstOfMonth,
  now,
  parseCalendarDay,
  parseTimeOfDay,
  today,
  toInstant,
  weekdayIndex,
} from '@church/time';
import type { Locator, Page } from '@playwright/test';
import type { Side } from '@/baseline';
import { act, type Step, type StepContext, wait } from '@/journey';
import { seedPassword } from '@/screens-personas';

/**
 * Shared setup for the planning journeys (#1564, J4). The development seed
 * holds a closed Sent Cycle (last month) and an upcoming Sent Cycle (from two
 * months ahead), no Draft. Journeys build what their leaf needs on their own
 * fresh database copy, over the admin API, with days relative to today.
 */

export const TIME_ZONE = 'America/Sao_Paulo';

/** Today in the Church Timezone; both sides render on the same day. */
export const TODAY = today({ instant: now(), timeZone: TIME_ZONE });

export function day(offset: number): CalendarDay {
  return addCalendarDays({ day: TODAY, days: offset });
}

/** A day of the seeded Sent Cycle two months ahead. */
export const UPCOMING_START = firstOfMonth({
  day: addCalendarMonths({ day: TODAY, months: 2 }),
});

/** An ISO instant for a Church-local day and `HH:mm`. */
export function at(onDay: CalendarDay, time: string): string {
  return toInstant({
    day: onDay,
    time: parseTimeOfDay({ value: time }),
    timeZone: TIME_ZONE,
  });
}

/** Per-side values (ids differ between the two databases). */
export function perSide<T>() {
  const values = new Map<Side, T>();
  return {
    set: (side: Side, value: T) => values.set(side, value),
    get: (side: Side): T => {
      const value = values.get(side);
      if (value === undefined) throw new Error(`nothing stored for ${side}`);
      return value;
    },
  };
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** One admin API call as the signed-in persona; throws with the answer on failure. */
export async function api<T = unknown>(
  { page, apiUrl }: StepContext,
  method: Method,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await page.request.fetch(apiUrl(path), {
    method,
    ...(data === undefined ? {} : { data }),
  });
  const text = await response.text();
  if (!response.ok()) {
    throw new Error(`${method} ${path}: ${response.status()} ${text}`);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function createCycle(
  context: StepContext,
  input: { name: string; startDate: string; endDate: string },
): Promise<string> {
  const cycle = await api<{ id: string }>(
    context,
    'POST',
    '/api/v1/admin/cycles',
    input,
  );
  return cycle.id;
}

export interface BlockInput {
  label: string;
  start: string;
  end: string;
  isPublic?: boolean;
}

export interface EventInput {
  title: string;
  start: string;
  end: string;
  blocks?: BlockInput[];
}

export interface CreatedEvent {
  eventId: string;
  blockIds: string[];
}

/** Adds an Event; without blocks it gets one block named "Culto" spanning it. */
export async function addEvent(
  context: StepContext,
  cycleId: string,
  input: EventInput,
): Promise<CreatedEvent> {
  const created = await api<{
    event: { id: string };
    eventTimeBlocks: { id: string }[];
  }>(context, 'POST', `/api/v1/admin/cycles/${cycleId}/events`, {
    title: input.title,
    start: input.start,
    end: input.end,
    eventTimeBlocks: (
      input.blocks ?? [{ label: 'Culto', start: input.start, end: input.end }]
    ).map((block) => ({
      label: block.label,
      startTime: block.start,
      endTime: block.end,
      isPublic: block.isPublic,
    })),
  });
  return {
    eventId: created.event.id,
    blockIds: created.eventTimeBlocks.map(({ id }) => id),
  };
}

export async function sendCycle(context: StepContext, cycleId: string) {
  await api(context, 'POST', `/api/v1/admin/cycles/${cycleId}/send`, {});
}

export async function cancelEvent(
  context: StepContext,
  cycleId: string,
  eventId: string,
  hidden = false,
) {
  await api(
    context,
    'POST',
    `/api/v1/admin/cycles/${cycleId}/events/${eventId}/cancel`,
    { confirmation: 'cancelar', hidden },
  );
}

export async function cancelBlock(
  context: StepContext,
  cycleId: string,
  event: CreatedEvent,
  blockIndex: number,
  hidden = false,
) {
  await api(
    context,
    'POST',
    `/api/v1/admin/cycles/${cycleId}/events/${event.eventId}/event-time-blocks/${event.blockIds[blockIndex]}/cancel`,
    { confirmation: 'cancelar', hidden },
  );
}

export interface Template {
  id: string;
  name: string;
}

export async function listTemplates(context: StepContext) {
  const { templates } = await api<{ templates: Template[] }>(
    context,
    'GET',
    '/api/v1/admin/event-templates',
  );
  return templates;
}

export async function templateId(context: StepContext, name: string) {
  const found = (await listTemplates(context)).find((t) => t.name === name);
  if (!found) throw new Error(`no template "${name}"`);
  return found.id;
}

export async function deleteAllTemplates(context: StepContext) {
  for (const { id } of await listTemplates(context)) {
    await api(context, 'DELETE', `/api/v1/admin/event-templates/${id}`);
  }
}

export async function createTemplate(
  context: StepContext,
  input: {
    name: string;
    weekdays: number[];
    blocks: { label: string; startTime: string; endTime: string }[];
    precedences?: { otherTemplateId: string; answer: string }[];
  },
): Promise<string> {
  const created = await api<{ id: string }>(
    context,
    'POST',
    '/api/v1/admin/event-templates',
    {
      name: input.name,
      recurrence: { kind: 'weekly', weekdays: input.weekdays },
      blocks: input.blocks,
      precedences: input.precedences,
    },
  );
  return created.id;
}

export async function applyTemplates(
  context: StepContext,
  cycleId: string,
  templateIds: string[],
) {
  await api(
    context,
    'POST',
    `/api/v1/admin/cycles/${cycleId}/apply-templates`,
    {
      templateIds,
    },
  );
}

/**
 * The fixtures most planning journeys share. The development seed holds Sent
 * Cycles for last month and the next two months, so the free days are the
 * rest of this month and from three months ahead on.
 *
 * - DRAFT "Planejamento": the whole month three months ahead.
 * - FUTURE "Ciclo enviado": the same month, Sent (never with DRAFT).
 * - CURRENT "Ciclo atual": today to the end of this month, Sent, holding
 *   "Dia de oração", which is running now.
 */
const AHEAD = firstOfMonth({
  day: addCalendarMonths({ day: TODAY, months: 3 }),
});

/** A day of the month three months ahead (0 is its first day). */
export function ahead(offset: number): CalendarDay {
  return addCalendarDays({ day: AHEAD, days: offset });
}

const AHEAD_END = addCalendarDays({
  day: firstOfMonth({ day: addCalendarMonths({ day: TODAY, months: 4 }) }),
  days: -1,
});

export const DRAFT = {
  name: 'Planejamento',
  startDate: AHEAD,
  endDate: AHEAD_END,
};
export const FUTURE = {
  name: 'Ciclo enviado',
  startDate: AHEAD,
  endDate: AHEAD_END,
};
export const CURRENT = {
  name: 'Ciclo atual',
  startDate: TODAY,
  endDate: addCalendarDays({
    day: firstOfMonth({ day: addCalendarMonths({ day: TODAY, months: 1 }) }),
    days: -1,
  }),
};

/** Two Draft Events: "Retiro de jovens" (two blocks) and "Vigília". */
export async function draftWithEvents(context: StepContext) {
  const cycleId = await createCycle(context, DRAFT);
  const retiro = await addEvent(context, cycleId, {
    title: 'Retiro de jovens',
    start: at(ahead(2), '19:00'),
    end: at(ahead(2), '22:00'),
    blocks: [
      {
        label: 'Louvor',
        start: at(ahead(2), '19:00'),
        end: at(ahead(2), '20:00'),
      },
      {
        label: 'Palavra',
        start: at(ahead(2), '20:00'),
        end: at(ahead(2), '22:00'),
      },
    ],
  });
  const vigilia = await addEvent(context, cycleId, {
    title: 'Vigília',
    start: at(ahead(5), '20:00'),
    end: at(ahead(5), '23:00'),
  });
  return { cycleId, retiro, vigilia };
}

/**
 * The Sent "Ciclo enviado": "Conferência" (blocks "Abertura" and "Plenária")
 * and "Encontro de casais", none started; and the Sent "Ciclo atual" with
 * "Dia de oração", running now: its "Vigília" block started at midnight and
 * its "Manhã" block is tomorrow.
 */
export async function sentWithEvents(context: StepContext) {
  const cycleId = await createCycle(context, FUTURE);
  const conferencia = await addEvent(context, cycleId, {
    title: 'Conferência',
    start: at(ahead(2), '19:00'),
    end: at(ahead(2), '22:00'),
    blocks: [
      {
        label: 'Abertura',
        start: at(ahead(2), '19:00'),
        end: at(ahead(2), '20:00'),
      },
      {
        label: 'Plenária',
        start: at(ahead(2), '20:00'),
        end: at(ahead(2), '22:00'),
      },
    ],
  });
  const casais = await addEvent(context, cycleId, {
    title: 'Encontro de casais',
    start: at(ahead(5), '19:00'),
    end: at(ahead(5), '21:00'),
  });
  await sendCycle(context, cycleId);
  const currentId = await createCycle(context, CURRENT);
  const oracao = await addEvent(context, currentId, {
    title: 'Dia de oração',
    start: at(TODAY, '00:00'),
    end: at(day(1), '23:00'),
    blocks: [
      { label: 'Vigília', start: at(TODAY, '00:00'), end: at(TODAY, '23:59') },
      { label: 'Manhã', start: at(day(1), '08:00'), end: at(day(1), '12:00') },
    ],
  });
  await sendCycle(context, currentId);
  return { cycleId, conferencia, casais, currentId, oracao };
}

/** A setup step that stores a value per side. */
export function setup<T>(
  name: string,
  store: ReturnType<typeof perSide<T>>,
  build: (context: StepContext) => Promise<T>,
): Step {
  return act(name, async (context) => {
    store.set(context.side, await build(context));
  });
}

export function openCycle(name: string, cycleOf: (side: Side) => string) {
  return act(name, async (context) => {
    await context.open(`/app/cycles/${cycleOf(context.side)}`);
    await context.page.getByTestId('selected-cycle-name').waitFor();
  });
}

/**
 * Waits for the toast a step raises (it may come a moment after the screen)
 * and until every toast is gone, so the capture never catches one fading.
 */
export function toastsGone(name = 'the toasts close') {
  return wait(name, async ({ page }) => {
    const toast = page.locator('[data-sonner-toast]').first();
    await toast.waitFor({ timeout: 3_000 }).catch(() => {});
    await toast.waitFor({ state: 'detached', timeout: 30_000 });
  });
}

export async function shown(page: Page, text: string | RegExp) {
  // A failed read shows only after its quiet retries.
  await page
    .getByText(text)
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: 60_000 });
}

const WEEKDAYS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Drives the Calendar+Popover date picker as a person would. */
export async function pickDate(page: Page, trigger: Locator, date: string) {
  const [year, month, dayOfMonth] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const weekday =
    WEEKDAYS[weekdayIndex({ day: parseCalendarDay({ value: date }) })];
  const label = `${weekday}, ${dayOfMonth} de ${MONTHS[month - 1]} de ${year}`;
  // Picking the day already set would toggle it off and keep the popover open.
  const shown = `${String(dayOfMonth).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
  if ((await trigger.textContent())?.includes(shown)) return;
  await trigger.click();
  const popover = page.locator('[data-slot="popover-content"]');
  await popover
    .getByRole('combobox', { name: 'Choose the Month' })
    .selectOption({ value: String(month - 1) });
  await popover
    .getByRole('combobox', { name: 'Choose the Year' })
    .selectOption({ label: String(year) });
  await popover.getByRole('button', { name: new RegExp(`${label}$`) }).click();
  await popover.waitFor({ state: 'detached' });
}

/** Types `HH:mm` into the segmented time field, then closes its quick picks. */
export async function typeTime(field: Locator, time: string) {
  const [hours, minutes] = time.split(':');
  await field.getByRole('spinbutton').first().click();
  await field.page().keyboard.type(hours ?? '');
  await field.page().keyboard.type(minutes ?? '');
  await field.page().keyboard.press('Escape');
}

/** Opens a row's ⋯ menu ("Ações de {name}") and waits for its items. */
export async function openRowMenu(page: Page, name: string) {
  await page
    .getByRole('button', { name: `Ações de ${name}`, exact: true })
    .first()
    .click();
  await page.getByRole('menu').waitFor();
}

/** Expands an Event's row in the desktop review. */
export async function expandEvent(page: Page, title: string) {
  const collapse = page.getByRole('button', { name: `Recolher ${title}` });
  if (await collapse.isVisible()) return;
  await page.getByRole('button', { name: `Expandir ${title}` }).click();
  await collapse.waitFor();
}

const REPO = path.join(import.meta.dir, '..', '..', '..');

/**
 * Signs in on the sign-in page with a seeded User's e-mail, as a person would
 * (e.g. Priscila, the admin of Igreja Colheita, whose Church plans nothing).
 */
export async function signInWithForm(page: Page, email: string) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(seedPassword(REPO));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((url) => url.pathname !== '/login');
}

export const COLHEITA_ADMIN = 'priscila.almeida@igreja-colheita.test';

/** Opens the New/Edit Cycle dialog's date fields and fills them. */
export async function fillCycleForm(
  page: Page,
  input: { name?: string; startDate?: string; endDate?: string },
) {
  const dialog = page.getByRole('dialog');
  if (input.name !== undefined) {
    await dialog.getByTestId('cycle-name-input').fill(input.name);
  }
  if (input.startDate) {
    await pickDate(
      page,
      dialog.getByTestId('cycle-start-date-input'),
      input.startDate,
    );
  }
  if (input.endDate) {
    await pickDate(
      page,
      dialog.getByTestId('cycle-end-date-input'),
      input.endDate,
    );
  }
}

/** The id of the first seeded Cycle in a state (`sent` is the upcoming one). */
export async function seededCycle(
  context: StepContext,
  state: 'sent' | 'past',
): Promise<string> {
  const { cycles } = await api<{ cycles: { id: string }[] }>(
    context,
    'GET',
    `/api/v1/admin/cycles?state=${state}`,
  );
  const id = cycles[0]?.id;
  if (!id) throw new Error(`no ${state} Cycle in the seed`);
  return id;
}

/** The first Event of a Cycle, as the admin read gives it. */
export async function firstEventOf(context: StepContext, cycleId: string) {
  const { events } = await api<{ events: { event: { id: string } }[] }>(
    context,
    'GET',
    `/api/v1/admin/cycles/${cycleId}`,
  );
  const id = events[0]?.event.id;
  if (!id) throw new Error(`Cycle ${cycleId} has no Event`);
  return id;
}

/** Presses a header button and waits for its dialog. */
export async function openDialog(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).first().click();
  await page
    .getByRole('dialog')
    .or(page.getByRole('alertdialog'))
    .first()
    .waitFor();
}

/** Closes whatever dialog is open with one of its buttons. */
export async function closeDialogWith(page: Page, button: string) {
  const dialog = page
    .getByRole('dialog')
    .or(page.getByRole('alertdialog'))
    .first();
  await dialog.getByRole('button', { name: button, exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
}

/** Chooses an item of a row's ⋯ menu and waits for the menu to go. */
export async function chooseMenuItem(page: Page, row: string, item: string) {
  await openRowMenu(page, row);
  await page.getByRole('menuitem', { name: item, exact: true }).click();
  await page.getByRole('menu').waitFor({ state: 'detached' });
}

/** The open cancel dialog, once it shows who will be told. */
export async function cancelDialogReady(page: Page) {
  const dialog = page.getByTestId('event-cancel-dialog');
  await dialog.getByTestId('event-cancel-impact').waitFor();
  return dialog;
}

/** Types "cancelar" (and ticks hide), confirms, and waits for the done message. */
export async function confirmCancel(
  page: Page,
  { confirm, hide = false }: { confirm: string; hide?: boolean },
) {
  const dialog = await cancelDialogReady(page);
  if (hide) await dialog.getByRole('checkbox').click();
  await dialog.getByLabel('Digite cancelar para confirmar').fill('cancelar');
  await dialog.getByRole('button', { name: confirm, exact: true }).click();
  await dialog.getByTestId('event-cancel-done').waitFor();
}

/** Closes the done cancel dialog with "Fechar". */
export async function closeCancelDone(page: Page) {
  const dialog = page.getByTestId('event-cancel-dialog');
  await footerButton(dialog, 'Fechar').click();
  await dialog.waitFor({ state: 'detached' });
}

/** The "Editar horários" dialog. */
export function editDialog(page: Page) {
  return page.getByTestId('event-edit-preview');
}

/**
 * Sets one edge of a time pair in "Editar horários" (`event-edit` or
 * `event-edit-block-N`, `start` or `end`), revealing its day when hidden.
 */
export async function setEditEdge(
  page: Page,
  input: { pair: string; edge: 'start' | 'end'; day?: string; time?: string },
) {
  const dialog = editDialog(page);
  const prefix = `${input.pair}-${input.edge}`;
  if (input.day) {
    const date = dialog.getByTestId(`${prefix}-date`);
    if (!(await date.isVisible())) {
      const other =
        input.pair === 'event-edit'
          ? 'Outro dia para o fim do evento'
          : `Outro dia para o bloco ${input.pair.split('-').pop()}`;
      await dialog.getByRole('button', { name: other }).click();
    }
    await pickDate(page, date, input.day);
  }
  if (input.time)
    await typeTime(dialog.getByTestId(`${prefix}-time`), input.time);
}

/** "Prever" in the open edit or move dialog, waiting for its answer. */
export async function preview(dialog: Locator) {
  const run = dialog.getByRole('button', { name: 'Prever', exact: true });
  // A form the screen already refuses keeps Prever disabled.
  if (await run.isDisabled()) return;
  await run.click();
  await dialog
    .getByRole('button', { name: 'Verificando…' })
    .waitFor({ state: 'detached' });
}

/** The "Prever alteração de horário" dialog. */
export function moveDialog(page: Page) {
  return page
    .getByTestId('event-move-preview')
    .or(page.getByTestId('block-move-preview'));
}

/** Sets the new start in the move dialog. */
export async function setMoveStart(
  page: Page,
  input: { day?: string; time?: string },
) {
  const dialog = moveDialog(page);
  if (input.day)
    await pickDate(page, dialog.locator('#event-move-start-date'), input.day);
  if (input.time) await typeTime(dialog, input.time);
}

/** The open template dialog (create or edit). */
export function templateDialog(page: Page) {
  return page
    .getByTestId('template-create-dialog')
    .or(page.getByTestId('template-edit-dialog'));
}

/** Fills block `index` (0-based) of the template form; adds it when missing. */
export async function fillTemplateBlock(
  page: Page,
  index: number,
  block: { label?: string; startTime?: string; endTime?: string },
) {
  const dialog = templateDialog(page);
  const rows = dialog.getByTestId('template-time-block-row');
  if ((await rows.count()) <= index) {
    await dialog.getByTestId('add-template-time-block-button').click();
  }
  const row = rows.nth(index);
  if (block.label !== undefined) {
    await row.getByTestId('template-time-block-label-input').fill(block.label);
  }
  if (block.startTime) {
    await typeTime(
      row.getByTestId('template-time-block-start-time-input'),
      block.startTime,
    );
  }
  if (block.endTime) {
    await typeTime(
      row.getByTestId('template-time-block-end-time-input'),
      block.endTime,
    );
  }
}

/** Opens the "Novo modelo" dialog from the Event templates list. */
export async function openNewTemplate(page: Page) {
  await page.getByTestId('new-template-button').click();
  await page.waitForURL((url) => url.pathname.endsWith('/event-templates/new'));
  await page.getByTestId('template-create-dialog').waitFor();
}

/**
 * The whole calendar month three months ahead: after the seeded upcoming Sent
 * Cycle, and it always holds a first Sunday.
 */
export const LATER_MONTH = {
  name: 'Mês livre',
  startDate: AHEAD,
  endDate: AHEAD_END,
};

/** A Ministry's id by name, as the admin list gives it. */
export async function ministryId(context: StepContext, name: string) {
  const { ministries } = await api<{
    ministries: { id: string; name: string }[];
  }>(context, 'GET', '/api/v1/ministries/');
  const found = ministries.find((ministry) => ministry.name === name);
  if (!found) throw new Error(`no Ministry "${name}"`);
  return found.id;
}

/** Saves a Ministry's Event groups (template names) over the API. */
export async function saveGroups(
  context: StepContext,
  ministry: string,
  groups: { name: string; templates: string[] }[],
  catchAllName: string | null = null,
) {
  const all = await listTemplates(context);
  const idOf = (name: string) => {
    const found = all.find((template) => template.name === name);
    if (!found) throw new Error(`no template "${name}"`);
    return found.id;
  };
  await api(context, 'PUT', `/api/v1/ministries/${ministry}/event-groups/`, {
    groups: groups.map(({ name, templates }) => ({
      name,
      templateIds: templates.map(idOf),
    })),
    catchAllName,
  });
}

/** A dialog's own footer button (its corner ✕ shares some names, e.g. "Fechar"). */
export function footerButton(dialog: Locator, name: string) {
  return dialog
    .locator('[data-slot="dialog-footer"]')
    .getByRole('button', { name, exact: true });
}
