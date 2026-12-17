import '@/components/dialog-list-fade.css';
import { m } from '@church/i18n/messages';
import type { RemovedBlockUsage } from './use-edit-template';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { pluralMessage } from '@/shared/utils/plural';

export interface TemplateBlockRemovalDialogProps {
  blocks: RemovedBlockUsage[];
  open: boolean;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Lists each removed block that still has Usual setup, with its own Ministry count. */
export function TemplateBlockRemovalDialog({
  blocks,
  open,
  pending,
  onConfirm,
  onCancel,
}: TemplateBlockRemovalDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
    >
      <AlertDialogContent
        data-testid="template-block-removal-dialog"
        className="data-[size=default]:sm:max-w-2xl"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.event_templates_remove_blocks_title()}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {m.event_templates_remove_blocks_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="dialog-list-fade list-disc space-y-1 ps-5 text-sm md:max-h-40 md:overflow-y-auto">
          {blocks.map((block) => (
            <li key={block.blockId}>
              {pluralMessage({
                count: block.ministryCount,
                one: () =>
                  m.event_templates_remove_block_count_one({
                    label: block.label,
                  }),
                other: () =>
                  m.event_templates_remove_block_count_other({
                    label: block.label,
                    count: block.ministryCount,
                  }),
              })}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {m.event_templates_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            data-testid="confirm-block-removal-button"
            onClick={onConfirm}
          >
            {m.event_templates_remove_blocks_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
