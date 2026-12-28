import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  type CalendarDay,
  compareInstants,
  formatMonthYear,
  formatShortWeekdayDate,
  instantSpan,
  now,
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  timeOfDaySpan,
  weekdayIndex,
} from '@lunalabs/time';
import { isAxiosError } from 'axios';
import type {
  CycleCalendarEventTimeBlockRow,
  CycleCalendarTableRow,
  CycleCalendarWeek,
  CyclesTableRow,
  TemplateFormState,
  TemplateLibraryTableRow,
  TemplateTimeBlockDraft,
} from './planning-admin.types';
import type {
  CanCancelEventInput,
  CanCancelEventTimeBlockInput,
  CanEditEventInput,
  CanOpenEventInput,
  ConflictingCycle,
  CycleCalendarTableRowInput,
  CycleEndValidityInput,
  CycleFormValidityInput,
  CycleStateLabelInput,
  CycleStateVariantInput,
  CyclesTableRowInput,
  DescribeTemplateInput,
  DescribeTemplateTimeBlockSpanInput,
  ErrorMessageInput,
  ErrorStatusInput,
  EventSpanLabelInput,
  EventStatusLabelInput,
  EventStatusVariantInput,
  GroupRowsByWeekInput,
  HasStartedInput,
  OutsideEvent,
  ReviewWindowInput,
  SelectedCycleIdInput,
  SelectedCycleInput,
  StateBadgeProps,
  SuggestCycleNameInput,
  TemplateBlockErrors,
  TemplateFormFromTemplateInput,
  TemplateFormValidityInput,
  TemplateLibraryTableRowInput,
  TemplateRequestBlocksInput,
  TemplateRequestBodyInput,
  TimeBlockCountInput,
} from './planning-admin.utils.types';
import type { UpdateEventTemplateBody } from '@/infrastructure/api/churchAPI.schemas';
import {
  dayOf,
  formatCalendarDateOnly,
  formatTimeOf,
} from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';
import { describeRecurrence } from '@/shared/utils/recurrence-phrase';
import { describeSpan } from '@/shared/utils/span-description';

export type {
  ConflictingCycle,
  DescribeTemplateTimeBlockSpanInput,
  EventSpanLabelInput,
  OutsideEvent,
  StateBadgeProps,
  TemplateBlockErrors,
} from './planning-admin.utils.types';

let templateTemplateTimeBlockDraftCounter = 0;

export function createEmptyTemplateTimeBlock(): TemplateTimeBlockDraft {
  templateTemplateTimeBlockDraftCounter += 1;

  return {
    key: `template-time-block-${templateTemplateTimeBlockDraftCounter}`,
    label: '',
    startTime: null,
    endTime: null,
    isPublic: false,
    place: '',
    placeAddressId: null,
  };
}

export function createEmptyTemplateForm(): TemplateFormState {
  return {
    name: '',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [createEmptyTemplateTimeBlock()],
  };
}

export function createTemplateFormFromTemplate({
  template,
}: TemplateFormFromTemplateInput): TemplateFormState {
  return {
    name: template.name,
    recurrence: template.recurrence,
    blocks: template.blocks.map((block) => ({
      key: block.id,
      persistedId: block.id,
      label: block.label,
      startTime: parseTimeOfDay({ value: block.startTime }),
      endTime: parseTimeOfDay({ value: block.endTime }),
      isPublic: block.isPublic,
      place: block.place ?? '',
      placeAddressId: block.placeAddressId,
    })),
  };
}

export function getSelectedCycleIdOrThrow({
  selectedCycleId,
}: SelectedCycleIdInput): string {
  if (!selectedCycleId) {
    throw new Error('No cycle selected');
  }

  return selectedCycleId;
}

export function describeTemplate({
  template,
  locale,
}: DescribeTemplateInput): string {
  const day = describeRecurrence({ recurrence: template.recurrence, locale });
  const count = template.blocks.length;
  const blockCount = pluralMessage({
    count,
    one: m.event_templates_block_count_one,
    other: () => m.event_templates_block_count_other({ count }),
  });
  return `${day} · ${blockCount}`;
}

/** `Runs 4h · ends next day` for a block whose end crosses midnight, or
 * `Runs 30m` for a same-day span (ADR-0003's computed-span confirmation). */
export function describeTemplateTimeBlockSpan({
  startTime,
  endTime,
}: DescribeTemplateTimeBlockSpanInput): string {
  return describeSpan({
    span: timeOfDaySpan({ start: startTime, end: endTime }),
  });
}

/** Request blocks in entered order (the server derives `order`); only blocks
 * loaded for edit carry their persisted `id`, so create never sends one. */
export function toTemplateRequestBlocks({
  blocks,
}: TemplateRequestBlocksInput): UpdateEventTemplateBody['blocks'] {
  return blocks.map((block) => {
    if (!block.startTime || !block.endTime) {
      throw new Error('Block is missing a start or end time');
    }

    return {
      ...(block.persistedId && { id: block.persistedId }),
      label: block.label.trim(),
      startTime: block.startTime,
      endTime: block.endTime,
      isPublic: block.isPublic,
      place: block.place.trim(),
      placeAddressId: block.placeAddressId,
    };
  });
}

/** The complete desired state sent by both create and edit. */
export function toTemplateRequestBody({
  form,
  precedences,
}: TemplateRequestBodyInput): UpdateEventTemplateBody {
  return {
    name: form.name.trim(),
    recurrence: form.recurrence,
    blocks: toTemplateRequestBlocks({ blocks: form.blocks }),
    ...(precedences?.length ? { precedences } : {}),
  };
}

/** Inline validation the editor can show before the server is asked. */
export function templateBlockErrors({
  blocks,
}: TemplateRequestBlocksInput): TemplateBlockErrors {
  const seen = new Map<string, string>();
  const duplicateLabelKeys = new Set<string>();
  const equalTimeKeys = new Set<string>();
  for (const block of blocks) {
    const label = block.label.trim().toLowerCase();
    if (label !== '') {
      const first = seen.get(label);
      if (first === undefined) {
        seen.set(label, block.key);
      } else {
        duplicateLabelKeys.add(first).add(block.key);
      }
    }
    if (block.startTime && block.startTime === block.endTime) {
      equalTimeKeys.add(block.key);
    }
  }
  return { duplicateLabelKeys, equalTimeKeys };
}

/**
 * A Draft still has to be opened, so it takes the needs-attention amber; Open
 * and Past are settled and stay neutral, Past the quietest.
 */
export function stateBadgeProps({
  state,
}: CycleStateVariantInput): StateBadgeProps {
  if (state === 'draft') {
    return {
      variant: 'outline',
      className:
        'border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300',
    };
  }

  return { variant: state === 'open' ? 'secondary' : 'outline' };
}

export function eventStatusBadgeVariant({
  status,
}: EventStatusVariantInput): 'destructive' | 'secondary' {
  if (status === 'cancelled') {
    return 'destructive';
  }

  return 'secondary';
}

/** Matches the server's `cycle.name` bound. */
export const CYCLE_NAME_MAX_LENGTH = 255;

export function isCycleNameTooLong({
  cycleForm,
}: CycleFormValidityInput): boolean {
  return cycleForm.name.trim().length > CYCLE_NAME_MAX_LENGTH;
}

/** Both dates chosen and the end day before the start day. */
export function isCycleRangeReversed({
  cycleForm,
}: CycleFormValidityInput): boolean {
  return (
    cycleForm.startDate !== '' &&
    cycleForm.endDate !== '' &&
    cycleForm.startDate > cycleForm.endDate
  );
}

/** The last day is chosen and before `today`: the Cycle would already be Past. */
export function isCycleAlreadyEnded({
  cycleForm,
  today,
}: CycleEndValidityInput): boolean {
  return cycleForm.endDate !== '' && cycleForm.endDate < today;
}

export function canCreateCycle({ cycleForm }: CycleFormValidityInput): boolean {
  return (
    cycleForm.name.trim() !== '' &&
    !isCycleNameTooLong({ cycleForm }) &&
    cycleForm.startDate !== '' &&
    cycleForm.endDate !== '' &&
    !isCycleRangeReversed({ cycleForm })
  );
}

/** `October 2026` / `Outubro 2026` for the start month; empty until chosen. */
export function suggestCycleName({
  startDate,
  locale,
}: SuggestCycleNameInput): string {
  return startDate === ''
    ? ''
    : formatMonthYear({ day: parseCalendarDay({ value: startDate }), locale });
}

/** The Cycles a 409 `OVERLAPPING_CYCLE` response names; none for any other failure. */
export function conflictingCyclesOf({
  error,
}: ErrorMessageInput): ConflictingCycle[] {
  const data = isAxiosError(error) ? error.response?.data : undefined;
  return data &&
    typeof data === 'object' &&
    'conflictingCycles' in data &&
    Array.isArray(data.conflictingCycles)
    ? data.conflictingCycles
    : [];
}

/** The Events a 409 `EVENT_OUTSIDE_CYCLE` edit refusal names; none for any other failure. */
export function outsideEventsOf({ error }: ErrorMessageInput): OutsideEvent[] {
  const data = isAxiosError(error) ? error.response?.data : undefined;
  return data &&
    typeof data === 'object' &&
    'outsideEvents' in data &&
    Array.isArray(data.outsideEvents)
    ? data.outsideEvents
    : [];
}

export function canSaveTemplate({
  templateForm,
}: TemplateFormValidityInput): boolean {
  const { duplicateLabelKeys } = templateBlockErrors({
    blocks: templateForm.blocks,
  });
  return (
    templateForm.name.trim() !== '' &&
    templateForm.blocks.length > 0 &&
    duplicateLabelKeys.size === 0 &&
    templateForm.blocks.every(
      (block) =>
        block.label.trim() !== '' &&
        block.startTime !== null &&
        block.endTime !== null &&
        // An end before its start crosses midnight (ADR-0003); only a
        // zero-length block (equal start and end) is invalid.
        block.startTime !== block.endTime,
    )
  );
}

/** Open and Past Cycles are review-only: only a Draft exposes mutation controls. */
export function cycleIsReadOnly({ cycle }: SelectedCycleInput): boolean {
  return Boolean(cycle) && cycle?.state !== 'draft';
}

export function cycleStateLabel({ state }: CycleStateLabelInput): string {
  if (state === 'open') return m.cycle_state_open();
  if (state === 'past') return m.cycle_state_past();
  return m.cycle_state_draft();
}

export function eventStatusLabel({ status }: EventStatusLabelInput): string {
  if (status === 'scheduled') return m.event_status_scheduled();
  if (status === 'cancelled') return m.event_status_cancelled();
  if (status === 'past') return m.event_status_past();
  return m.event_status_draft();
}

export function timeBlockCountLabel({ count }: TimeBlockCountInput): string {
  return pluralMessage({
    count,
    one: () => m.cycle_review_time_block_count_one(),
    other: () => m.cycle_review_time_block_count_other({ count }),
  });
}

/** A missing record, or a malformed id in its link: a read by id refuses
 * that with 422 before looking, and no retry can find it. */
export function isNotFoundError({ error }: ErrorStatusInput): boolean {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return status === 404 || status === 422;
}

const DAYS_IN_WEEK = 7;

/** Groups Events by the Sunday-first Church-local week of their start day
 * (the weekday-index convention of Event templates), so a multi-day Event
 * appears once, in the week it starts. Rows come in the server's order
 * (start, end, title, id; `listCycleEvents`). */
export function groupRowsByWeek({
  rows,
  timeZone,
}: GroupRowsByWeekInput): CycleCalendarWeek[] {
  const weeks = new Map<string, CycleCalendarWeek>();

  for (const row of rows) {
    const day = dayOf({ value: row.start, timeZone });
    const weekStart = addCalendarDays({
      day,
      days: -weekdayIndex({ day }),
    });
    const week = weeks.get(weekStart) ?? {
      weekStart,
      weekEnd: addCalendarDays({ day: weekStart, days: DAYS_IN_WEEK - 1 }),
      rows: [],
    };
    week.rows.push(row);
    weeks.set(weekStart, week);
  }

  return [...weeks.values()];
}

/** Label key for an Event: `day_based` when its start and end fall on
 * different CalendarDays in the Church Timezone, else `hourly`. */
export function eventSpanLabel({
  start,
  end,
  timeZone,
}: EventSpanLabelInput): 'hourly' | 'day_based' {
  const { crossesToNextDay } = instantSpan({
    start: parseInstant({ value: start }),
    end: parseInstant({ value: end }),
    timeZone,
  });
  return crossesToNextDay ? 'day_based' : 'hourly';
}

export function toCyclesTableRow({
  cycle,
  currentCycleId,
}: CyclesTableRowInput): CyclesTableRow {
  return {
    id: cycle.id,
    name: cycle.name,
    window: `${formatCalendarDateOnly({ value: cycle.startDate })} – ${formatCalendarDateOnly({ value: cycle.endDate })}`,
    state: cycle.state,
    eventCount: cycle.eventCount,
    isRunning: cycle.id === currentCycleId,
  };
}

export function toTemplateLibraryTableRow({
  template,
  locale,
}: TemplateLibraryTableRowInput): TemplateLibraryTableRow {
  return {
    id: template.id,
    name: template.name,
    weekday: describeRecurrence({ recurrence: template.recurrence, locale }),
    blockCount: template.blocks.length,
    publicBlockCount: template.publicBlockCount,
    description: describeTemplate({ template, locale }),
  };
}

export function toCycleCalendarTableRow({
  eventGroup,
}: CycleCalendarTableRowInput): CycleCalendarTableRow {
  const isOnlyEventTimeBlockInEvent = eventGroup.eventTimeBlocks.length === 1;

  return {
    eventId: eventGroup.event.id,
    title: eventGroup.event.title,
    location: eventGroup.event.location,
    start: eventGroup.event.start,
    end: eventGroup.event.end,
    status: eventGroup.event.status,
    isHidden: eventGroup.event.isHidden,
    eventTimeBlocks: eventGroup.eventTimeBlocks.map(
      (eventTimeBlock): CycleCalendarEventTimeBlockRow => ({
        eventTimeBlockId: eventTimeBlock.id,
        label: eventTimeBlock.label ?? m.cycle_review_time_block_fallback(),
        startTime: eventTimeBlock.startTime,
        endTime: eventTimeBlock.endTime,
        status: eventTimeBlock.status,
        isHidden: eventTimeBlock.isHidden,
        isOnlyEventTimeBlockInEvent,
      }),
    ),
  };
}

/** Admin cancellation's window closes at the scope's start. */
function hasStarted({ start }: HasStartedInput): boolean {
  const currentInstant = now();
  const startInstant = parseInstant({ value: start });
  return compareInstants({ left: currentInstant, right: startInstant }) >= 0;
}

/** A scheduled Event of an Open Cycle until it ends; a running one included. */
export function canEditEvent({
  cycleState,
  eventStatus,
  end,
}: CanEditEventInput): boolean {
  const lifecycleAllows = canCancelEventBlocks({ cycleState, eventStatus });
  const endInstant = parseInstant({ value: end });
  return (
    lifecycleAllows && compareInstants({ left: now(), right: endInstant }) < 0
  );
}

/** An active block that has not started; a started sibling does not matter. */
export function canCancelEventTimeBlock({
  eventAllows,
  status,
  start,
}: CanCancelEventTimeBlockInput): boolean {
  return eventAllows && status === 'active' && !hasStarted({ start });
}

/** A scheduled Event of an Open Cycle; each block is judged on its own start. */
export function canCancelEventBlocks({
  cycleState,
  eventStatus,
}: Omit<CanCancelEventInput, 'start'>): boolean {
  return cycleState === 'open' && eventStatus === 'scheduled';
}

/** A scheduled Event of an Open Cycle that has not started; the server decides. */
export function canCancelEvent({
  cycleState,
  eventStatus,
  start,
}: CanCancelEventInput): boolean {
  const lifecycleAllows = canCancelEventBlocks({ cycleState, eventStatus });
  return lifecycleAllows && !hasStarted({ start });
}

/**
 * `dom., 03/01 · 08:00 – 20:30` on an Event; only the hours on a Time block
 * that stays on its Event's first day (`eventStart`). A day outside the
 * Cycle's year shows its year.
 */
export function formatReviewWindow({
  start,
  end,
  eventStart,
  cycleStart,
  timeZone,
}: ReviewWindowInput): string {
  const startDay = dayOf({ value: start, timeZone });
  const endDay = dayOf({ value: end, timeZone });
  const from = formatTimeOf({ value: start, timeZone });
  const to = formatTimeOf({ value: end, timeZone });
  const onEventDay =
    eventStart !== undefined &&
    startDay === dayOf({ value: eventStart, timeZone }) &&
    endDay === startDay;
  if (onEventDay) return `${from} – ${to}`;

  const locale = getLocale() === 'en' ? 'en' : 'pt-BR';
  const cycleYear = cycleStart.slice(0, 4);
  const dayText = (day: CalendarDay) =>
    formatShortWeekdayDate({
      day,
      locale,
      withYear: day.slice(0, 4) !== cycleYear,
    });
  const endText = startDay === endDay ? to : `${dayText(endDay)} · ${to}`;
  return `${dayText(startDay)} · ${from} – ${endText}`;
}

/** The eye: a Draft's Events and an Open Cycle's scheduled ones. */
export function canOpenEvent({
  cycleState,
  eventStatus,
}: CanOpenEventInput): boolean {
  if (eventStatus === 'cancelled') return false;
  return (
    cycleState === 'draft' ||
    (cycleState === 'open' && eventStatus === 'scheduled')
  );
}
