import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  fileQuery,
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
 * Every file of the export, in order: the PDF is one file holding every
 * part; images are read by page, and a split's part by part, until the
 * server answers 404 past the last.
 */
async function readExportFiles({
  ministryId,
  cycleId,
  format,
  layout,
  names,
  range,
  split,
}: ScheduleExportSettings): Promise<ExportPage[]> {
  const cuts = splitQuery({ split });
  const file = fileQuery({ format, layout, names });
  if (format === 'pdf') {
    const pdf = await exportApi.getScheduleExportFile(ministryId, cycleId, {
      ...file,
      ...range,
      ...cuts,
    });
    return [{ blob: pdf, number: 1 }];
  }
  return readExportPages({
    byPart: split.length > 0,
    read: ({ page, part }) =>
      exportApi.getScheduleExportFile(ministryId, cycleId, {
        ...file,
        page,
        ...range,
        ...cuts,
        ...(part ? { part } : {}),
      }),
  });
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
    queryKey: ['schedule-export-files', settings],
    queryFn: async () => {
      try {
        return await readExportFiles(settings);
      } catch (error) {
        const message = await refusalMessage(error);
        throw new Error(message ?? m.export_download_failed());
      }
    },
    enabled: enabled && previewSettled,
    // Kept while the dialog is open, like the preview it follows.
    staleTime: Number.POSITIVE_INFINITY,
  });
}
