import { exportFileName } from '@church/domain-rules/export-file-name';
import { m } from '@church/i18n/messages';
import { zipSync } from 'fflate';
import { EXPORT_FILE_TYPE } from '@/features/scheduling/hooks/use-schedule-export-files';
import type { NameExportFilesInput } from '@/features/scheduling/utils/export/schedule-export-downloads.types';
import type { ZipExportFilesInput } from '@/features/scheduling/utils/export/schedule-export-zip.types';
import type { ExportZipNameInput } from '@/features/scheduling/utils/export/schedule-export-zip-name.types';

/**
 * The files as the leader keeps or sends them: named, typed, after their
 * part with Uma por parte, and numbered when there are several.
 */
export function nameExportFiles({
  files,
  format,
  name,
  isDraft,
  partName,
}: NameExportFilesInput): File[] {
  const count = files.length;
  return files.map(({ blob, number }) => {
    const suffixes = [
      ...(isDraft ? [m.export_draft()] : []),
      ...(partName ? [partName] : []),
      ...(count > 1
        ? [m.export_file_part({ part: String(number), count: String(count) })]
        : []),
    ];
    const fileName = exportFileName({ name, suffixes });
    return new File([blob], `${fileName}.${format}`, {
      type: EXPORT_FILE_TYPE[format],
    });
  });
}

/** The ZIP's name: the export's, a Rascunho's mark, and the part it holds. */
export function exportZipName({
  name,
  isDraft,
  partName,
}: ExportZipNameInput): string {
  const suffixes = [
    ...(isDraft ? [m.export_draft()] : []),
    ...(partName ? [partName] : []),
  ];
  return `${exportFileName({ name, suffixes })}.zip`;
}

/** Hands a file to the browser under its own name. */
export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * One .zip of the files, built in the browser, each under its own name with
 * no folders. Images and PDFs are compressed already: they are stored as is.
 */
export async function zipExportFiles({
  files,
  zipName,
}: ZipExportFilesInput): Promise<File> {
  const entries = Object.fromEntries(
    await Promise.all(
      files.map(
        async (file) =>
          [file.name, new Uint8Array(await file.arrayBuffer())] as const,
      ),
    ),
  );
  const zip = zipSync(entries, { level: 0 });
  return new File([zip], zipName, { type: 'application/zip' });
}
