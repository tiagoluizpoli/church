import type { Instant } from '@lunalabs/time';
import type { GetCycle200EventsItem } from '@/infrastructure/api/churchAPI.schemas';

/** One labelled Time block row; `id` is set only for a persisted block. */
export interface EventEditorBlock {
  key: string;
  id?: string;
  label: string;
  start: Instant;
  end: Instant;
  isPublic: boolean;
  place: string;
  placeAddressId: string | null;
  /** A persisted block that has started: Público and place no longer change. */
  locked: boolean;
  /** The initial whole-Event row follows title and bounds until edited. */
  followsEvent: boolean;
}

export interface EventEditorFormState {
  title: string;
  location: string;
  start: Instant;
  end: Instant;
  blocks: EventEditorBlock[];
}

/** The inclusive Cycle days an Event's Church-local start must fall within. */
export interface EventEditorCycleRange {
  startDate: string;
  endDate: string;
}

export interface CreateEventFormInput {
  cycle: EventEditorCycleRange;
  timeZone: string;
}

export interface EditEventFormInput {
  graph: GetCycle200EventsItem;
}

export interface AddBlockInput {
  form: EventEditorFormState;
}

export type EventFieldChange =
  | { field: 'title' | 'location'; value: string }
  | { field: 'start' | 'end'; value: Instant };

export interface ChangeEventFieldInput {
  form: EventEditorFormState;
  change: EventFieldChange;
}

export type EventBlockChange =
  | { blockKey: string; field: 'label'; value: string }
  | { blockKey: string; field: 'start' | 'end'; value: Instant }
  | { blockKey: string; field: 'isPublic'; value: boolean }
  | { blockKey: string; field: 'place'; value: string }
  | { blockKey: string; field: 'placeAddressId'; value: string | null };

export interface ChangeBlockInput {
  form: EventEditorFormState;
  change: EventBlockChange;
}

export interface EventBlockErrors {
  label?: string;
  time?: string;
}

export interface EventEditorErrors {
  start?: string;
  end?: string;
  blocks: Map<string, EventBlockErrors>;
  /** A refusal with no field of its own, e.g. no Time block left. */
  form?: string;
}

export interface EventEditorErrorsInput {
  form: EventEditorFormState;
  cycle: EventEditorCycleRange;
  timeZone: string;
}

export interface IsPositiveInput {
  start: Instant;
  end: Instant;
}

export interface CanSaveEventInput {
  form: EventEditorFormState;
  errors: EventEditorErrors;
}

export interface ToCreateEventBodyInput {
  form: EventEditorFormState;
}

export interface ToUpdateEventBodyInput {
  form: EventEditorFormState;
}

/** Where a server refusal is shown: an Event field, one row, or the form. */
export type EventSaveRefusalTarget =
  | { kind: 'start' | 'end' | 'form' }
  | { kind: 'block'; index: number; part: 'label' | 'time' };

export interface EventSaveRefusal {
  target: EventSaveRefusalTarget;
  message: string;
  /** The Cycle left Draft meanwhile: the authoritative state must reload. */
  stateConflict: boolean;
}

export interface ToEventSaveRefusalInput {
  error: unknown;
}

/** The refusal envelope fields this editor reads, across 409 and 422. */
export interface EventRefusalBody {
  error?: string;
  field?: string;
}

export interface FieldTargetInput {
  field: string | undefined;
}
