import type { CalendarDay } from '@church/time';
import type { ChurchId, CycleId, MinistryId } from '../../branded-ids';
import type { IScheduleChangeReader } from './schedule-change-reader';
import type { EventGroupRepository } from '@/domain/contracts/infrastructure/event-group.repository';
import type { ScheduleExportRepository } from '@/domain/contracts/infrastructure/schedule-export.repository';
import type {
  TypstFormat,
  TypstRenderer,
  TypstRenderInput,
} from '@/domain/contracts/infrastructure/typst-renderer';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';

/**
 * One way Separar cuts: per Event group, per Monday-to-Sunday week, per
 * Sector or per Role.
 */
export type ScheduleExportSplit = 'group' | 'week' | 'sector' | 'role';

/**
 * Ordenar: `date`, every service of a part in date and time order; `group`,
 * group by group in the Ministry's order, the catch-all last, by date inside
 * each. It orders inside each part and never cuts.
 */
export type ScheduleExportOrder = 'date' | 'group';

export interface ReadScheduleExportInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  /** Inclusive Church-local days inside the Cycle; an open side is the Cycle's own. */
  from?: CalendarDay;
  to?: CalendarDay;
  /**
   * Separar, in priority order: each part of a cut is cut again by the next
   * one. Empty or left out: one part.
   */
  split?: ScheduleExportSplit[];
  /**
   * `short`: each person's first and last word, checked for clashes across the
   * whole export. Left out: full names.
   */
  names?: ScheduleExportNames;
  /** Never `group` with a `group` cut in `split`. */
  order: ScheduleExportOrder;
}

/** How people's names read: as registered, or first and last word. */
export type ScheduleExportNames = 'full' | 'short';

/** A person serving, or an empty spot (`name: null`, drafts only). */
export interface ScheduleExportPerson {
  name: string | null;
  role: string;
}

export interface ScheduleExportSector {
  name: string;
  /** Alphabetical position of the Sector in its Ministry. */
  paletteIndex: number;
  people: ScheduleExportPerson[];
}

export interface ScheduleExportShift {
  label: string | null;
  /** The Shift's day, for a multi-day Event only. */
  day: CalendarDay | null;
  /** Church-local `HH:mm`. */
  startTime: string;
  endTime: string;
  sectors: ScheduleExportSector[];
}

export interface ScheduleExportTimeBlock {
  label: string | null;
  cancelled: boolean;
  shifts: ScheduleExportShift[];
}

export interface ScheduleExportEvent {
  startDay: CalendarDay;
  endDay: CalendarDay;
  title: string;
  cancelled: boolean;
  timeBlocks: ScheduleExportTimeBlock[];
}

/**
 * One service: an Event's time block, or a cancelled Event as a whole. A
 * cancelled block keeps no times and no Shifts.
 */
export interface ScheduleExportService {
  startDay: CalendarDay;
  endDay: CalendarDay;
  title: string;
  /** The whole export uses the Event's title once: the service is named by it. */
  oneOff: boolean;
  cancelled: boolean;
  /** Church-local `HH:mm` of the block's first Shift; null when cancelled. */
  startTime: string | null;
  /** Church-local `HH:mm` of the block's last Shift; null when cancelled. */
  endTime: string | null;
  shifts: ScheduleExportShift[];
  /** Its Event group when the part is ordered by group; null by date or without Event groups. */
  group: ScheduleExportServiceGroup | null;
  /** The first service of its group's run in the part: where a layout names the group. */
  groupStart: boolean;
}

/** The Event group a service runs in. */
export interface ScheduleExportServiceGroup {
  kind: Exclude<ScheduleExportGroupKind, 'list'>;
  /** As written; null for a catch-all keeping its default name. */
  name: string | null;
}

/**
 * How a group of Events reads: `list` is one plain list in date order (an
 * export ordered by date, unless the part is cut by group, or a Ministry
 * without Event groups), `group` a
 * named Event group, `catchAll` every Event no group holds.
 */
export type ScheduleExportGroupKind = 'list' | 'group' | 'catchAll';

export interface ScheduleExportGroup {
  kind: ScheduleExportGroupKind;
  /** Null for the plain list, and for a catch-all keeping its default name. */
  name: string | null;
  events: ScheduleExportEvent[];
}

/**
 * What a part holds: `all` the whole export, else one Event group (`group`,
 * `catchAll`), week, Sector or Role.
 */
export type ScheduleExportPartKind =
  | 'all'
  | 'group'
  | 'catchAll'
  | 'week'
  | 'sector'
  | 'role';

/** One cut on a part's way down Separar's order. */
export interface ScheduleExportPartStep {
  kind: Exclude<ScheduleExportPartKind, 'all'>;
  /** As `ScheduleExportPart.name`, for this cut. */
  name: string | null;
  week: ScheduleExportRange | null;
}

export interface ScheduleExportPart {
  /** The last cut's kind: `all` unsplit. `name` and `week` are the last cut's too. */
  kind: ScheduleExportPartKind;
  /**
   * The group, Sector or Role name as the church wrote it; null for `all`,
   * a `week` and a catch-all keeping its default name.
   */
  name: string | null;
  /** A `week` part's Monday to Sunday, kept inside the exported range. */
  week: ScheduleExportRange | null;
  /** Every cut that made the part, in Separar's order; empty unsplit. */
  path: ScheduleExportPartStep[];
  singleSector: string | null;
  singleRole: string | null;
  /**
   * The part's Events as the export orders them: by date one plain `list`;
   * by group the Ministry's Event groups in order, the catch-all last, never
   * an empty group.
   */
  groups: ScheduleExportGroup[];
  /**
   * Every service of the groups' Events, in the groups' order and in date
   * and time order inside each: what the layouts draw.
   */
  services: ScheduleExportService[];
}

export interface ScheduleExportMinistry {
  name: string;
}

export interface ScheduleExportCycle {
  name: string;
  startDate: CalendarDay;
  endDate: CalendarDay;
}

/** The inclusive days exported: the Cycle's span unless narrowed. */
export interface ScheduleExportRange {
  from: CalendarDay;
  to: CalendarDay;
}

/**
 * The export's ordered tree of facts (parts → Events → time blocks → Shifts
 * → Sectors → people). Never ready-made text: every output localizes it.
 */
export interface ScheduleExportData {
  ministry: ScheduleExportMinistry;
  cycle: ScheduleExportCycle;
  range: ScheduleExportRange;
  /** No Event of the Schedule was ever published. */
  isDraft: boolean;
  hasUnsentChanges: boolean;
  singleSector: string | null;
  singleRole: string | null;
  /** Names of different Volunteers equal ignoring case, accents and spaces. */
  duplicateNames: string[][];
  parts: ScheduleExportPart[];
}

/** The data plus what the rendered file embeds. */
export interface ScheduleExport {
  data: ScheduleExportData;
  logoKey: string | null;
  /** `#rrggbb`, or null for the app's own primary. */
  accentColor: string | null;
  changedAt: Date;
}

export interface ScheduleExportRenderContextInput {
  exported: ScheduleExport;
}

export type ScheduleExportRenderContext = Pick<
  TypstRenderInput,
  'creationTimestamp' | 'logoKey' | 'inputs'
>;

export interface DbScheduleExportReaderDependencies {
  scheduleExportRepository: ScheduleExportRepository;
  eventGroupRepository: EventGroupRepository;
  scheduleChangeReader: IScheduleChangeReader;
  unitOfWork: UnitOfWork;
  typstRenderer: TypstRenderer;
}

/**
 * `columns`: Datas em colunas; `rows`: Datas em linhas; `wall`: Mural de
 * cartões; `phone`: Cartões para celular. Each makes the images and the
 * PDF's pages.
 */
export type ScheduleExportLayout = 'columns' | 'rows' | 'wall' | 'phone';

export interface CountScheduleExportPagesInput {
  exported: ScheduleExport;
  /** The data with its fixed text, localized by the caller. */
  payload: unknown;
  layout: ScheduleExportLayout;
}

export interface RenderScheduleExportFileInput
  extends CountScheduleExportPagesInput {
  /** `svg` is one preview page of what the layout lays out. */
  format: TypstFormat;
  /** 1-based page of a PNG or SVG; an empty file past the last page. */
  page?: number;
}

export interface IScheduleExportReader {
  /**
   * Throws `ExportScheduleNotFoundError` when the Ministry has no Schedule in
   * the Cycle, `InvalidDateRangeError` when `from` is after `to` and
   * `ExportRangeOutsideCycleError` when either reaches past the Cycle.
   */
  read(input: ReadScheduleExportInput): Promise<ScheduleExport>;
  /**
   * The layout's file or page: a Datas em colunas, Datas em linhas or Mural
   * image is 1600×1131 px, a card page 1080 px wide and at most 1600 px
   * tall. Throws `TypstRenderError` when it fails.
   */
  renderFile(input: RenderScheduleExportFileInput): Promise<Uint8Array>;
  /** How many pages (images) the layout lays the payload out on. */
  countPages(input: CountScheduleExportPagesInput): Promise<number>;
}
