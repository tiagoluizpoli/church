export interface ZipExportFilesInput {
  /** The named files, each kept under its own name. */
  files: File[];
  /** The ZIP's own name, with its .zip. */
  zipName: string;
}
