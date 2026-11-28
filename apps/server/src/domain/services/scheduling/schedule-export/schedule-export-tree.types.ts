import type { CalendarDay } from '@church/time';
import type {
  ScheduleExportEvent,
  ScheduleExportPart,
  ScheduleExportPartKind,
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
}

export interface BuildScheduleExportPartInput {
  rows: ScheduleExportRow[];
  context: ScheduleExportPartContext;
  kind: ScheduleExportPartKind;
  name?: string | null;
  week?: ScheduleExportRange | null;
}

export interface SplitScheduleExportInput {
  split: ScheduleExportSplit;
  /** The unsplit export's one part. */
  whole: ScheduleExportPart;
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

export interface RowsByInput {
  rows: ScheduleExportRow[];
  key: (row: ScheduleExportRow) => string | null;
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
