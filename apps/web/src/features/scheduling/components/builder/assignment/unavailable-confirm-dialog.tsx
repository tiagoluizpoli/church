import { m } from '@church/i18n/messages';
import { AssigneeRoleBadge } from './assignee-role-badge';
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
import { Spinner } from '@/components/ui/spinner';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

interface UnavailableConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  volunteerName: string;
  volunteerMembership?: AssigneeMembership;
  eventTimeBlockLabel: string;
  isPending: boolean;
  onConfirm: () => void;
}

export function UnavailableConfirmDialog({
  open,
  onOpenChange,
  volunteerName,
  volunteerMembership,
  eventTimeBlockLabel,
  isPending,
  onConfirm,
}: UnavailableConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-1">
            {m.builder_unavailable_confirm_title()}
            <AssigneeRoleBadge
              membership={volunteerMembership}
              fullNameOnExpand={volunteerName}
            />
          </AlertDialogTitle>
          <AlertDialogDescription>
            {m.builder_unavailable_confirm_description({
              name: volunteerName,
              shift: eventTimeBlockLabel,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel>
            {m.builder_unavailable_confirm_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
          >
            {isPending ? <Spinner /> : null}
            {isPending
              ? m.builder_unavailable_confirm_saving()
              : m.builder_unavailable_confirm_action()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
