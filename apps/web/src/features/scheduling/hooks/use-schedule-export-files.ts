import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  fileQuery,
  perQuery,
  previewQueryOptions,
  readExportPages,
  splitQuery,
} from '@/features/scheduling/components/prepare/schedule-export-preview';
import type {
  ExportPage,
  ScheduleExportSettings,
} from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type {
  DownloadFormat,
  UseScheduleExportFilesInput,
} from '@/features/scheduling/hooks/use-schedule-export-files.types';
import { exportApi } from '@/utils/api-instances';
import { isModuleOffError } from '@/utils/module-off';

/** Each format's MIME type; the share sheet takes the PDF as a document. */
export const EXPORT_FILE_TYPE = {
  pdf: 'application/pdf',
  png: 'image/png',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const satisfies Record<DownloadFormat, string>;

/** The refusal's translated message; a blob download carries it as a Blob. */
async function refusalMessage(error: unknown): Promise<string | undefined> {
  if (!isAxiosError(error) || !(error.response?.data instanceof Blob)) {
    return undefined;
  }
  try {
    const { message } = JSON.parse(await error.response.data.text());
    return typeof message === 'string' && message ? message : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Every file of the export, or of the part with Por arquivo, in order:
 * the PDF is one file; images are read by page until the server answers
 * 404 past the last.
 */
async function readExportFiles({
  ministryId,
  cycleId,
  format,
  layout,
  names,
  range,
  split,
  per,
  part,
}: ScheduleExportSettings): Promise<ExportPage[]> {
  const query = {
    ...fileQuery({ format, layout, names }),
    ...range,
    ...splitQuery({ split }),
    ...perQuery({ per, part }),
  };
  if (format === 'pdf') {
    const pdf = await exportApi.getScheduleExportFile(
      ministryId,
      cycleId,
      query,
    );
    return [{ blob: pdf, number: 1 }];
  }
  return readExportPages({
    read: ({ page }) =>
      exportApi.getScheduleExportFile(ministryId, cycleId, { ...query, page }),
  });
}

/**
 * The files of these settings, read once and kept while the dialog is open:
 * the footer's prefetch and Baixar todas as partes share them.
 */
export function exportFilesQueryOptions(settings: ScheduleExportSettings) {
  return {
    queryKey: ['schedule-export-files', settings],
    queryFn: async () => {
      try {
        return await readExportFiles(settings);
      } catch (error) {
        if (isModuleOffError({ error })) throw error;
        const message = await refusalMessage(error);
        throw new Error(message ?? m.export_download_failed());
      }
    },
    // Kept while the dialog is open, like the preview it follows.
    staleTime: Number.POSITIVE_INFINITY,
  };
}

/**
 * The export's real files, fetched in the background once the preview of
 * the same settings settled, so Baixar and Compartilhar never wait (#1251).
 * A refusal carries the server's translated message.
 */
export function useScheduleExportFiles({
  settings,
  enabled,
}: UseScheduleExportFilesInput) {
  const preview = useQuery({ ...previewQueryOptions(settings), enabled });
  const previewSettled = preview.isSuccess && !preview.isPlaceholderData;
  return useQuery({
    ...exportFilesQueryOptions(settings),
    enabled: enabled && previewSettled,
  });
}
