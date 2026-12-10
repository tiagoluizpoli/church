import { exportFilesQueryOptions } from '@/features/scheduling/hooks/use-schedule-export-files';
import type { ReadAllExportPartsInput } from '@/features/scheduling/utils/export/read-all-export-parts.types';
import { nameExportFiles } from '@/features/scheduling/utils/export/schedule-export-downloads';
import {
  scheduleExportSheets,
  writeScheduleWorkbook,
} from '@/features/scheduling/utils/export/schedule-export-workbook';

/**
 * Baixar todas as partes: every part's files as Uma por parte makes them,
 * part after part, each named after its part. Excel gives each part its own
 * workbook of one sheet. A part already read comes from the browser's copy.
 */
export async function readAllExportParts({
  queryClient,
  settings,
  format,
  data,
  partNames,
  name,
  locale,
}: ReadAllExportPartsInput): Promise<File[]> {
  const files: File[] = [];
  for (const [index, part] of data.parts.entries()) {
    const pages =
      format === 'xlsx'
        ? [
            {
              blob: await writeScheduleWorkbook({
                sheets: scheduleExportSheets({
                  data: { ...data, parts: [part] },
                  locale,
                }).sheets,
              }),
              number: 1,
            },
          ]
        : await queryClient.fetchQuery(
            exportFilesQueryOptions({
              ...settings,
              per: 'part',
              part: index + 1,
            }),
          );
    files.push(
      ...nameExportFiles({
        files: pages,
        format,
        name,
        isDraft: data.isDraft,
        partName: partNames[index] ?? null,
      }),
    );
  }
  return files;
}
