import type {
  GetScheduleExportData200PartsItemPathItemKind,
  GetScheduleExportPreviewOrder,
  GetScheduleExportPreviewPer,
} from '@/infrastructure/api/churchAPI.schemas';

/** Arquivo: the file the server renders, images or one PDF of them. */
export type ExportFormat = 'pdf' | 'png';

/** Layout: how the images and the PDF's pages look. */
export type ExportLayout = 'columns' | 'rows' | 'wall' | 'phone';

/** Nomes: as registered, or first and last name. */
export type ExportNames = 'full' | 'short';

export interface FileQueryInput {
  format: ExportFormat;
  layout: ExportLayout;
  names: ExportNames;
}

export interface PreviewRange {
  from: string;
  to: string;
}

/** One way Separar splits; several split in priority order. A part's cut is also a `catchAll`, never a choice. */
export type ExportSplitBy = Exclude<
  GetScheduleExportData200PartsItemPathItemKind,
  'catchAll'
>;

export interface SplitQueryInput {
  /** In priority order; empty keeps one part. */
  split: ExportSplitBy[];
}

/** Ordenar por: date and time (`date`), or group by group (`group`). */
export type ExportOrder = GetScheduleExportPreviewOrder;

export interface OrderQueryInput {
  order: ExportOrder;
}

/** Once split: Uma exportação (`export`) or Uma por parte (`part`). */
export type ExportPer = GetScheduleExportPreviewPer;

export interface PerQueryInput {
  per: ExportPer;
  /** 1-based; Uma por parte's part shown. */
  part: number;
}

/** What one export is: the preview, the files and their summary follow it. */
export interface ScheduleExportSettings {
  ministryId: string;
  cycleId: string;
  format: ExportFormat;
  layout: ExportLayout;
  names: ExportNames;
  /** Null: the whole Cycle. */
  range: PreviewRange | null;
  /** Separar's ways in priority order, at most two; empty keeps one part. */
  split: ExportSplitBy[];
  /** Ordenar por, inside each part; never `group` while Separar uses grupo. */
  order: ExportOrder;
  /** `export` unsplit: the files hold every part. */
  per: ExportPer;
  /** 1-based part the files hold with `per: 'part'`; 1 otherwise. */
  part: number;
}

export interface ScheduleExportPreviewProps {
  /** The settings once they rested for the pause. */
  settings: ScheduleExportSettings;
  /** With Uma por parte, the part's name, to label its images. */
  partName: string | null;
  /** The settings changed since: the pages are dimmed until the pause ends. */
  outdated?: boolean;
}

/** One page or image of the file. */
export interface ExportPage {
  blob: Blob;
  /** 1-based. */
  number: number;
}

/** The preview's pages and how many images the file makes. */
export interface ExportPreview {
  pages: ExportPage[];
  /** Every part's images, or the part's with Uma por parte; as many as the PDF's pages. */
  imageCount: number;
}

export interface PreviewPageProps {
  page: Blob;
  label: string;
}

/** Which page to read: 1-based. */
export interface ExportPageRequest {
  page: number;
}

export type ReadPage = (request: ExportPageRequest) => Promise<Blob>;

export interface ReadExportPagesInput {
  read: ReadPage;
}
