import type {
  ExportPartPlace,
  ExportPer,
} from '@church/domain-rules/schedule-export-per';
import type { ExportPartStepFacts } from '@church/domain-rules/schedule-export-wording';
import type { Locale } from '@church/i18n/runtime';
import type {
  ScheduleExportData,
  ScheduleExportPart,
} from '@/modules/scheduling/domain/contracts/application/schedule-export-reader';

export interface ScheduleExportTextInput {
  data: ScheduleExportData;
  locale: Locale;
}

export interface ScheduleExportRenderPayloadInput
  extends ScheduleExportTextInput {
  /** Each Separar level's choice (`exportPerLevels`). */
  per: ExportPer[];
}

export interface ScheduleExportPartNameInput {
  part: ScheduleExportPart;
  locale: Locale;
}

export interface ScheduleExportPartTextInput
  extends ScheduleExportPartNameInput {
  place: ExportPartPlace;
}

export interface ScheduleExportStepsNameInput {
  steps: readonly ExportPartStepFacts[];
  locale: Locale;
}

/** A part's own header lines. */
export interface ScheduleExportPartText {
  /** Null for the one part of an unsplit export. */
  name: string | null;
  /** The part's single Role and/or Sector line, when there is one. */
  single: string | null;
  /** Its Por arquivo and Por imagem cuts, named in the image's header. */
  header: string | null;
  /** Its Juntas cuts, named over the part where it runs on. */
  label: string | null;
  /** Starts a fresh image. */
  fresh: boolean;
}

export interface ScheduleExportColumnsText {
  date: string;
  event: string;
  time: string;
  sector: string;
  people: string;
}

/** Fixed text in the request locale; the template never writes its own. */
export interface ScheduleExportText {
  kicker: string;
  range: string;
  /** Each part's header lines, in the parts' order. */
  parts: ScheduleExportPartText[];
  draft: string;
  cancelled: string;
  emptySpot: string;
  /** How a spot a Person who deleted their account fills reads. */
  deletedAccount: string;
  /** Tags of a card cut across columns or images: its later pieces' heading. */
  continued: string;
  /** The end of a piece whose next piece is in the next column. */
  continuesNextColumn: string;
  /** The end of a piece whose next piece starts the next image. */
  continuesNextImage: string;
  /** The catch-all Event group's default name. */
  catchAll: string;
  columns: ScheduleExportColumnsText;
}

/**
 * What a Typst template reads: the data untouched, the fixed text, and the
 * data's days and `HH:mm` times as they read in the locale.
 */
export interface ScheduleExportRenderPayload {
  data: ScheduleExportData;
  text: ScheduleExportText;
  days: Record<string, string>;
  times: Record<string, string>;
}

export interface ScheduleExportFileNameInput extends ScheduleExportTextInput {
  /** The Por arquivo cuts the file is named after; none for the whole export. */
  path?: readonly ExportPartStepFacts[];
  /** After the part's name, such as ` - parte 2 de 3`. */
  suffixes?: string[];
}

export interface AttachmentDispositionInput {
  name: string;
}
