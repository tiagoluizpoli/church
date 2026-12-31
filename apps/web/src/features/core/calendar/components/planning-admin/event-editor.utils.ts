import { m } from '@church/i18n/messages';
import {
  addCalendarDays,
  compareCalendarDays,
  compareInstants,
  now,
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  today,
  toInstant,
} from '@lunalabs/time';
import { isAxiosError } from 'axios';
import type {
  AddBlockInput,
  CanSaveEventInput,
  ChangeBlockInput,
  ChangeEventFieldInput,
  CreateEventFormInput,
  EditEventFormInput,
  EventBlockErrors,
  EventEditorErrors,
  EventEditorErrorsInput,
  EventEditorFormState,
  EventRefusalBody,
  EventSaveRefusal,
  EventSaveRefusalTarget,
  FieldTargetInput,
  IsPositiveInput,
  ToCreateEventBodyInput,
  ToEventSaveRefusalInput,
  ToUpdateEventBodyInput,
} from './event-editor.utils.types';
import type {
  CreatePlanningEventBody,
  UpdatePlanningEventBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { requestErrorMessage } from '@/shared/utils/request-error-message';

export type {
  EventBlockChange,
  EventBlockErrors,
  EventEditorBlock,
  EventEditorCycleRange,
  EventEditorErrors,
  EventEditorFormState,
  EventFieldChange,
  EventSaveRefusal,
  EventSaveRefusalTarget,
} from './event-editor.utils.types';

const DEFAULT_EVENT_START_TIME = parseTimeOfDay({ value: '19:00' });
const DEFAULT_EVENT_END_TIME = parseTimeOfDay({ value: '21:00' });

let blockKeySequence = 0;

function nextBlockKey(): string {
  blockKeySequence += 1;
  return `event-block-${blockKeySequence}`;
}

/**
 * A new Event with one row covering all of it, on tomorrow kept within the
 * Cycle: its first day before it starts, its last day once tomorrow is past it.
 */
export function createEventForm({
  cycle,
  timeZone,
}: CreateEventFormInput): EventEditorFormState {
  const firstDay = parseCalendarDay({ value: cycle.startDate.slice(0, 10) });
  const lastDay = parseCalendarDay({ value: cycle.endDate.slice(0, 10) });
  const tomorrow = addCalendarDays({
    day: today({ instant: now(), timeZone }),
    days: 1,
  });
  const day =
    compareCalendarDays({ left: tomorrow, right: firstDay }) < 0
      ? firstDay
      : compareCalendarDays({ left: tomorrow, right: lastDay }) > 0
        ? lastDay
        : tomorrow;
  const start = toInstant({ day, time: DEFAULT_EVENT_START_TIME, timeZone });
  const end = toInstant({ day, time: DEFAULT_EVENT_END_TIME, timeZone });
  return {
    title: '',
    location: '',
    start,
    end,
    blocks: [
      {
        key: nextBlockKey(),
        label: '',
        start,
        end,
        isPublic: false,
        place: '',
        placeAddressId: null,
        locked: false,
        followsEvent: true,
      },
    ],
  };
}

/** A persisted Event as the editor holds it: every row is already its own. */
export function editEventForm({
  graph,
}: EditEventFormInput): EventEditorFormState {
  const { event, eventTimeBlocks } = graph;
  return {
    title: event.title,
    location: event.location ?? '',
    start: parseInstant({ value: event.start }),
    end: parseInstant({ value: event.end }),
    blocks: eventTimeBlocks.map((block) => ({
      key: nextBlockKey(),
      id: block.id,
      label: block.label ?? '',
      start: parseInstant({ value: block.startTime }),
      end: parseInstant({ value: block.endTime }),
      isPublic: block.isPublic,
      place: block.place ?? '',
      placeAddressId: block.placeAddressId,
      locked:
        compareInstants({
          left: parseInstant({ value: block.startTime }),
          right: now(),
        }) <= 0,
      followsEvent: false,
    })),
  };
}

/** A further row starts as the whole Event, already the person's own. */
export function addEventBlock({ form }: AddBlockInput): EventEditorFormState {
  return {
    ...form,
    blocks: [
      ...form.blocks,
      {
        key: nextBlockKey(),
        label: '',
        start: form.start,
        end: form.end,
        isPublic: false,
        place: '',
        placeAddressId: null,
        locked: false,
        followsEvent: false,
      },
    ],
  };
}

/** Applies an Event field; only rows still following the Event move with it. */
export function changeEventField({
  form,
  change,
}: ChangeEventFieldInput): EventEditorFormState {
  const next = { ...form, [change.field]: change.value };
  return {
    ...next,
    blocks: next.blocks.map((block) =>
      block.followsEvent
        ? { ...block, label: next.title, start: next.start, end: next.end }
        : block,
    ),
  };
}

/** Editing a row makes it the person's own: it stops following the Event. */
export function changeEventBlock({
  form,
  change,
}: ChangeBlockInput): EventEditorFormState {
  return {
    ...form,
    blocks: form.blocks.map((block) =>
      block.key === change.blockKey
        ? { ...block, [change.field]: change.value, followsEvent: false }
        : block,
    ),
  };
}

function isPositive({ start, end }: IsPositiveInput): boolean {
  return compareInstants({ left: start, right: end }) < 0;
}

/**
 * The server's final-graph rules, checked before Save: positive bounds, a
 * Church-local start day inside the inclusive Cycle, contained rows and
 * labels unique ignoring case. Blank text only disables Save.
 */
export function eventEditorErrors({
  form,
  cycle,
  timeZone,
}: EventEditorErrorsInput): EventEditorErrors {
  const errors: EventEditorErrors = { blocks: new Map() };
  const eventIsPositive = isPositive({ start: form.start, end: form.end });
  if (!eventIsPositive) {
    errors.end = m.error_validation_invalid_event_bounds();
  }

  const startDay = today({ instant: form.start, timeZone });
  const firstDay = parseCalendarDay({ value: cycle.startDate.slice(0, 10) });
  const lastDay = parseCalendarDay({ value: cycle.endDate.slice(0, 10) });
  if (
    compareCalendarDays({ left: startDay, right: firstDay }) < 0 ||
    compareCalendarDays({ left: startDay, right: lastDay }) > 0
  ) {
    errors.start = m.error_event_outside_cycle();
  }

  if (form.blocks.length === 0) {
    errors.form = m.error_last_remaining_event_time_block();
  }

  const seenLabels = new Set<string>();
  for (const block of form.blocks) {
    const blockErrors: EventBlockErrors = {};
    const labelKey = block.label.trim().toLowerCase();
    if (labelKey !== '' && seenLabels.has(labelKey)) {
      blockErrors.label = m.error_validation_duplicate_event_time_block_label();
    }
    seenLabels.add(labelKey);

    if (!isPositive({ start: block.start, end: block.end })) {
      blockErrors.time = m.error_validation_invalid_event_bounds();
    } else if (
      eventIsPositive &&
      (compareInstants({ left: block.start, right: form.start }) < 0 ||
        compareInstants({ left: block.end, right: form.end }) > 0)
    ) {
      blockErrors.time = m.error_validation_event_time_block_out_of_bounds();
    }

    if (blockErrors.label || blockErrors.time) {
      errors.blocks.set(block.key, blockErrors);
    }
  }

  return errors;
}

export function canSaveEvent({ form, errors }: CanSaveEventInput): boolean {
  return (
    form.title.trim() !== '' &&
    form.blocks.every((block) => block.label.trim() !== '') &&
    !errors.start &&
    !errors.end &&
    !errors.form &&
    errors.blocks.size === 0
  );
}

export function toCreateEventBody({
  form,
}: ToCreateEventBodyInput): CreatePlanningEventBody {
  const location = form.location.trim();
  return {
    title: form.title.trim(),
    ...(location ? { location } : {}),
    start: form.start,
    end: form.end,
    eventTimeBlocks: form.blocks.map((block) => ({
      label: block.label.trim(),
      startTime: block.start,
      endTime: block.end,
      isPublic: block.isPublic,
      place: block.place.trim(),
      placeAddressId: block.placeAddressId,
    })),
  };
}

/** The complete desired graph: rows keep their ids; new rows have none. */
export function toUpdateEventBody({
  form,
}: ToUpdateEventBodyInput): UpdatePlanningEventBody {
  const body = toCreateEventBody({ form });
  return {
    ...body,
    eventTimeBlocks: body.eventTimeBlocks.map((block, index) => {
      const id = form.blocks[index]?.id;
      return id ? { id, ...block } : block;
    }),
  };
}

const BLOCK_FIELD_PATTERN = /^eventTimeBlocks\.(\d+)(?:\.(\w+))?$/;

function fieldTarget({ field }: FieldTargetInput): EventSaveRefusalTarget {
  if (field === 'start' || field === 'end') {
    return { kind: field };
  }
  const match = field ? BLOCK_FIELD_PATTERN.exec(field) : null;
  if (match) {
    return {
      kind: 'block',
      index: Number(match[1]),
      part: match[2] === 'label' ? 'label' : 'time',
    };
  }
  return { kind: 'form' };
}

/** Places the server's localized refusal beside the field it names. */
export function toEventSaveRefusal({
  error,
}: ToEventSaveRefusalInput): EventSaveRefusal {
  const body = isAxiosError<EventRefusalBody>(error)
    ? error.response?.data
    : undefined;
  const message = requestErrorMessage(error);
  if (body?.error === 'EVENT_OUTSIDE_CYCLE') {
    return { target: { kind: 'start' }, message, stateConflict: false };
  }
  return {
    target: fieldTarget({ field: body?.field }),
    message,
    stateConflict:
      body?.error === 'ILLEGAL_STATE_TRANSITION' ||
      body?.error === 'EVENT_CANCELLED',
  };
}
