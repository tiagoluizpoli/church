/** Several files waiting for the leader's answer, and the ZIP's name. */
export interface ExportDownloadRequest {
  files: File[];
  zipName: string;
}
