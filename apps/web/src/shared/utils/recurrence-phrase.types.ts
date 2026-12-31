import type { Locale } from '@lunalabs/time';
import type { UpdateEventTemplateBodyRecurrence as Recurrence } from '@/infrastructure/api/churchAPI.schemas';

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Ordinal = 1 | 2 | 3 | 4 | 5 | 'last';

export type MonthlyEntry = Extract<
  Recurrence,
  { kind: 'monthly' }
>['entries'][number];

export interface DescribeRecurrenceInput {
  recurrence: Recurrence;
  /** Nth weekdays a weekly Recurrence loses to a winning template ("Todo domingo, exceto o 1º"). */
  exceptOrdinals?: Ordinal[];
  locale: Locale;
}

export interface WeekdayInput {
  weekday: Weekday;
}

export interface LocaleInput {
  locale: Locale;
}

export interface TextInput extends LocaleInput {
  text: string;
}

export interface WeekdaysInput extends LocaleInput {
  weekdays: Weekday[];
}

export interface EntriesInput extends LocaleInput {
  entries: MonthlyEntry[];
}
