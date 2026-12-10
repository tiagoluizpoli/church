import type { CalendarDay } from '@church/time';
import type {
  ScheduleExportEvent,
  ScheduleExportGroup,
  ScheduleExportOrder,
  ScheduleExportPartStep,
  ScheduleExportRange,
  ScheduleExportSplit,
} from '@/domain/contracts/application/schedule-export-reader';
import type { EventGroupSetup } from '@/domain/contracts/infrastructure/event-group.repository';
import type { ScheduleExportRow } from '@/domain/contracts/infrastructure/schedule-export.repository';

export interface BuildScheduleExportEventsInput {
  rows: ScheduleExportRow[];
  paletteIndexBySectorId: Map<string, number>;
  withEmptySpots: boolean;
  timeZone: string;
}

export interface ScheduleExportPartContext {
  paletteIndexBySectorId: Map<string, number>;
  withEmptySpots: boolean;
  timeZone: string;
  setup: EventGroupSetup;
  /** Ordenar, inside each part. */
  order: ScheduleExportOrder;
  /** Titles the whole export uses once, wherever the part is cut. */
  oneOffTitles: Set<string>;
}

export interface BuildScheduleExportPartInput {
  rows: ScheduleExportRow[];
  context: ScheduleExportPartContext;
  /** The cuts that made the part; empty for the whole export. */
  path?: ScheduleExportPartStep[];
}

export interface SplitScheduleExportInput {
  /** Separar's cuts, in priority order. */
  split: ScheduleExportSplit[];
  rows: ScheduleExportRow[];
  context: ScheduleExportPartContext;
  range: ScheduleExportRange;
  sectorIds: string[];
  roleIds: string[];
}

export interface WeekOfInput {
  day: CalendarDay;
  range: ScheduleExportRange;
}

export interface RowsByInput<Key> {
  rows: ScheduleExportRow[];
  /** Null leaves the row out. */
  key: (row: ScheduleExportRow) => Key | null;
}

export interface ScheduleExportSingles {
  singleSector: string | null;
  singleRole: string | null;
}

export interface ExportSinglesInput {
  events: ScheduleExportEvent[];
}

export interface SingleValueInput {
  values: string[];
}

export interface EventTemplateIdsInput {
  rows: ScheduleExportRow[];
}

export interface GroupScheduleExportEventsInput {
  events: ScheduleExportEvent[];
  /** Each Event's EventTemplate, in the Events' order. */
  templateIds: (string | null)[];
  setup: EventGroupSetup;
}

export interface RowCut {
  step: ScheduleExportPartStep;
  rows: ScheduleExportRow[];
}

export interface CutRowsInput {
  by: ScheduleExportSplit;
  rows: ScheduleExportRow[];
  context: ScheduleExportPartContext;
  range: ScheduleExportRange;
  sectorIds: string[];
  roleIds: string[];
}

/** What is left to cut: the rows so far, the cuts that made them, the cuts still to make. */
export interface SplitStepInput {
  rows: ScheduleExportRow[];
  path: ScheduleExportPartStep[];
  rest: ScheduleExportSplit[];
}

export interface OneOffTitlesInput {
  rows: ScheduleExportRow[];
}

export interface PartServicesInput {
  events: ScheduleExportEvent[];
  /** Titles the whole export uses once. */
  oneOffTitles: Set<string>;
}

export interface GroupServicesInput {
  groups: ScheduleExportGroup[];
  /** Titles the whole export uses once. */
  oneOffTitles: Set<string>;
}
