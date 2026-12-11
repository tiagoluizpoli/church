import { exportFiles } from '@church/domain-rules/schedule-export-per';
import { exportFilesQueryOptions } from '@/features/scheduling/hooks/use-schedule-export-files';
import type { ReadAllExportPartsInput } from '@/features/scheduling/utils/export/read-all-export-parts.types';
import { nameExportFiles } from '@/features/scheduling/utils/export/schedule-export-downloads';
import {
  scheduleExportSheets,
  writeScheduleWorkbook,
} from '@/features/scheduling/utils/export/schedule-export-workbook';

/**
 * Baixar todas as partes: every file Por arquivo makes, one after another,
 * each named after its part. Excel gives each file its own workbook, a
 * sheet per part in it. A file already read comes from the browser's copy.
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
  const groups = exportFiles({ parts: data.parts, per: settings.per });
  for (const [index, group] of groups.entries()) {
    const pages =
      format === 'xlsx'
        ? [
            {
              blob: await writeScheduleWorkbook({
                sheets: scheduleExportSheets({
                  data: { ...data, parts: group.parts },
                  locale,
                }).sheets,
              }),
              number: 1,
            },
          ]
        : await queryClient.fetchQuery(
            exportFilesQueryOptions({
              ...settings,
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
