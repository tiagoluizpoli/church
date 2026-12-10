import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ScheduleExportDownloadChoice } from '@/features/scheduling/components/prepare/schedule-export-download-choice';
import type { ExportDownloadRequest } from '@/features/scheduling/components/prepare/schedule-export-download-choice.types';
import type { ScheduleExportFooterProps } from '@/features/scheduling/components/prepare/schedule-export-footer.types';
import { EXPORT_FILE_TYPE } from '@/features/scheduling/hooks/use-schedule-export-files';
import type { DownloadFormat } from '@/features/scheduling/hooks/use-schedule-export-files.types';
import {
  exportZipName,
  nameExportFiles,
  saveFile,
} from '@/features/scheduling/utils/export/schedule-export-downloads';

/**
 * Whether this device's share sheet takes files of the format. Never the
 * workbook: share sheets that claim to take it still reject it (#1108).
 */
function canShareFormat(format: DownloadFormat): boolean {
  if (format === 'xlsx' || typeof navigator.canShare !== 'function') {
    return false;
  }
  const probe = new File([], `probe.${format}`, {
    type: EXPORT_FILE_TYPE[format],
  });
  return navigator.canShare({ files: [probe] });
}

/**
 * Baixar everywhere; with Uma por parte, Baixar esta parte and Baixar todas
 * as partes. Several files ask whether they land as one .zip or one by one;
 * one file downloads at once. Compartilhar only on a phone whose share sheet
 * takes the files (#1251), never for Excel (#1252): it acts on the
 * prefetched files at once, so the share sheet opens on the tap itself, and
 * sends the files themselves in one call, never a ZIP, only the part shown
 * with Uma por parte.
 */
export function ScheduleExportFooter({
  format,
  name,
  isDraft,
  files,
  partName,
  readAllParts,
  isMobile,
  isFetching,
  error,
  summary,
  onDone,
}: ScheduleExportFooterProps) {
  const named = files
    ? nameExportFiles({ files, format, name, isDraft, partName })
    : undefined;
  // Several files ask how to land; one downloads straight away.
  const [asking, setAsking] = useState(false);
  const [request, setRequest] = useState<ExportDownloadRequest | null>(null);
  const [readingAll, setReadingAll] = useState(false);
  const share = () => {
    if (!named) return;
    navigator.share({ files: named }).then(onDone, (refusal: unknown) => {
      // The leader closed the share sheet.
      if (refusal instanceof DOMException && refusal.name === 'AbortError')
        return;
      toast.error(m.export_share_failed());
    });
  };
  // One file downloads at once; several ask first.
  const download = (chosen: ExportDownloadRequest) => {
    const [only] = chosen.files;
    if (only && chosen.files.length === 1) {
      saveFile(only);
      onDone();
      return;
    }
    setRequest(chosen);
    setAsking(true);
  };
  const downloadAll = () => {
    if (!readAllParts) return;
    setReadingAll(true);
    readAllParts()
      .then(
        // Every part: the ZIP is named after the export alone.
        (all) =>
          download({
            files: all,
            zipName: exportZipName({ name, isDraft, partName: null }),
          }),
        (failure: unknown) =>
          toast.error(
            failure instanceof Error && failure.message
              ? failure.message
              : m.export_download_failed(),
          ),
      )
      .finally(() => setReadingAll(false));
  };
  const sharable = isMobile && canShareFormat(format);
  const perPart = readAllParts !== null;
  return (
    <>
      <div className="space-y-1 text-xs sm:mr-auto sm:self-center">
        {summary ? <p data-export-summary>{summary}</p> : null}
        {isDraft ? (
          <p className="text-muted-foreground">{m.export_draft_notice()}</p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive">
            {error.message}
          </p>
        ) : null}
      </div>
      <div className="schedule-export-actions">
        {/* On a phone that shares the files, sending is the main action. */}
        {sharable ? (
          <Button disabled={!named} onClick={share}>
            {m.export_share()}
          </Button>
        ) : null}
        {perPart ? (
          <Button
            variant="outline"
            data-all-parts
            disabled={!named || readingAll}
            onClick={downloadAll}
          >
            {readingAll ? <Spinner /> : null}
            {m.export_download_all_parts()}
          </Button>
        ) : null}
        <Button
          variant={sharable ? 'outline' : 'default'}
          // Without Compartilhar, Baixar takes a phone's whole row.
          data-full-row={sharable ? undefined : ''}
          disabled={!named}
          onClick={() => {
            if (named)
              download({
                files: named,
                zipName: exportZipName({ name, isDraft, partName }),
              });
          }}
        >
          {isFetching ? <Spinner /> : null}
          {perPart ? m.export_download_part() : m.export_download()}
        </Button>
      </div>
      <ScheduleExportDownloadChoice
        open={asking}
        request={request}
        onClose={() => setAsking(false)}
        onDone={onDone}
      />
    </>
  );
}
