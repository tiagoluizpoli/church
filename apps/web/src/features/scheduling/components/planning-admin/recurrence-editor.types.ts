import type { TemplateRecurrence } from './planning-admin.types';

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Entry = Extract<
  TemplateRecurrence,
  { kind: 'monthly' }
>['entries'][number];

export type Ordinal = Extract<Entry, { kind: 'nthWeekday' }>['ordinal'];

export interface EntryChangeInput {
  index: number;
  entry: Entry;
}

export interface EntryRemoveInput {
  index: number;
}

export interface RecurrenceChangeInput {
  recurrence: TemplateRecurrence;
}

export interface RecurrenceEditorProps {
  recurrence: TemplateRecurrence;
  onChange: (input: RecurrenceChangeInput) => void;
}

export interface EntryRowProps {
  entry: Entry;
  index: number;
  canRemove: boolean;
  onEntryChange: (input: EntryChangeInput) => void;
  onRemove: (input: EntryRemoveInput) => void;
}
