import type { ExportPage } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { DownloadFormat } from '@/features/scheduling/hooks/use-schedule-export-files.types';

/** What names an export's files and its ZIP. */
export interface ExportNameFacts {
  /** The localized "Escala - <Ministry> - <Cycle>". */
  name: string;
  isDraft: boolean;
  /** When the files hold one part (Uma por parte), the part's name. */
  partName: string | null;
}

export interface ExportNameInput extends ExportNameFacts {
  /** After the part's name, such as "parte 1 de 3". */
  more?: string[];
}

export interface NameExportFilesInput extends ExportNameFacts {
  files: ExportPage[];
  format: DownloadFormat;
}

export interface ZipExportFilesInput {
  /** The named files, each kept under its own name. */
  files: File[];
  /** The ZIP's own name, with its .zip. */
  zipName: string;
}
