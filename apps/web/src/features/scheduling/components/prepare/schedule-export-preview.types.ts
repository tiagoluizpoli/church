import type { GetScheduleExportData200PartsItemPathItemKind } from '@/infrastructure/api/churchAPI.schemas';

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

/** What one export is: the preview, the files and their summary follow it. */
export interface ScheduleExportSettings {
  ministryId: string;
  cycleId: string;
  format: ExportFormat;
  layout: ExportLayout;
  names: ExportNames;
  /** Null: the whole Cycle. */
  range: PreviewRange | null;
  /** Separar's ways in priority order; empty keeps one part. */
  split: ExportSplitBy[];
}

export interface ScheduleExportPreviewProps {
  /** The settings once they rested for the pause. */
  settings: ScheduleExportSettings;
  /** Each part's name, in order, to label a split's table images. */
  partNames: (string | null)[];
  /** The settings changed since: the pages are dimmed until the pause ends. */
  outdated?: boolean;
}

/** One page or image of the export; `part` is set on a split's images. */
export interface ExportPage {
  blob: Blob;
  /** 1-based. */
  part?: number;
  /** 1-based, inside its part. */
  number: number;
}

/** The preview's pages and how many images the whole export makes. */
export interface ExportPreview {
  pages: ExportPage[];
  /** Every part's images, as many as the PDF's pages. */
  imageCount: number;
}

export interface PreviewPageProps {
  page: Blob;
  label: string;
}

/** Which page to read: 1-based, inside the 1-based part of a split's images. */
export interface ExportPageRequest {
  page: number;
  part?: number;
}

export type ReadPage = (request: ExportPageRequest) => Promise<Blob>;

export interface ReadExportPagesInput {
  /** A split's images: read part by part. */
  byPart: boolean;
  read: ReadPage;
}
