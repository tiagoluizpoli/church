import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { ScheduleExportDownloadChoiceProps } from '@/features/scheduling/components/prepare/schedule-export-download-choice-props.types';
import {
  saveFile,
  zipExportFiles,
} from '@/features/scheduling/utils/export/schedule-export-downloads';

/**
 * "São N arquivos. Como você quer baixar?": one .zip (the default) or the
 * files one by one. Asked on every download of several files, never
 * remembered.
 */
export function ScheduleExportDownloadChoice({
  open,
  request,
  onClose,
  onDone,
}: ScheduleExportDownloadChoiceProps) {
  const separate = () => {
    if (!request) return;
    onClose();
    for (const file of request.files) saveFile(file);
    onDone();
  };
  const zip = () => {
    if (!request) return;
    onClose();
    zipExportFiles(request).then(
      (file) => {
        saveFile(file);
        onDone();
      },
      () => toast.error(m.export_download_failed()),
    );
  };
  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* Wide enough for the three answers on one row. */}
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.export_download_choice_title({
              count: String(request?.files.length ?? 0),
            })}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.export_download_cancel()}</AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={separate}>
            {m.export_download_separate()}
          </AlertDialogAction>
          <AlertDialogAction autoFocus onClick={zip}>
            {m.export_download_zip()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
