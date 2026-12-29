import './remove-from-ministry-dialog.css';
import { m } from '@church/i18n/messages';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import type { SelfAwareMembershipDialogProps } from '@/features/core/people/components/membership-dialog.types';
import { UpcomingAssignmentsAlert } from '@/features/core/people/components/upcoming-assignments-alert';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import type { MembershipFailure } from '@/shared/ministry-membership/use-membership-change.types';
import { peopleApi } from '@/utils/api-instances';

/** The server's bound on the remover's message. */
const MESSAGE_MAX_LENGTH = 500;

/** Remove from a Ministry behind a confirmation; the server decides who may and what blocks it. */
export function RemoveFromMinistryDialog({
  memberId,
  personName,
  card,
  isSelf,
  open,
  onOpenChange,
}: SelfAwareMembershipDialogProps) {
  const { refresh, afterSelfReduction, closeIfStale } = useMembershipChange({
    memberId,
  });
  const closeDialog = () => onOpenChange(false);
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MembershipFailure | null>(null);
  const [message, setMessage] = useState('');
  // Cancel stays the safe first stop; focusing the optional field would open a phone keyboard.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const names = { name: personName, ministry: card.ministryName };
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const ownDescription = schedulingOff
    ? m.people_remove_own_from_ministry_description_scheduling_off
    : m.people_remove_own_from_ministry_description;
  const otherDescription = schedulingOff
    ? m.people_remove_from_ministry_description_scheduling_off
    : m.people_remove_from_ministry_description;
  const describeRemoval = isSelf ? ownDescription : otherDescription;

  const [shownOpen, setShownOpen] = useState(false);

  // Each opening starts empty.
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setFailure(null);
      setMessage('');
    }
  }

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      const note = message.trim();
      await peopleApi.endMinistryMembership(
        memberId,
        card.membershipId,
        note ? { message: note } : {},
      );
      closeDialog();
      toast.success(
        isSelf
          ? m.people_removed_own_from_ministry_toast(names)
          : m.people_removed_from_ministry_toast(names),
      );
      // With the person out of the remover's reach, their page is a dead end.
      if (isSelf) await afterSelfReduction();
      else if (!(await refresh())) await navigate({ to: '/app/people' });
    } catch (error) {
      const { code, assignments } = readMembershipRefusal(error);
      if (code === 'UPCOMING_ASSIGNMENTS' && assignments) {
        setFailure({ kind: 'blocked', assignments });
      } else if (!(await closeIfStale({ code, close: closeDialog }))) {
        setFailure({
          kind: 'message',
          message: m.people_remove_from_ministry_failed(),
        });
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
    >
      <AlertDialogContent
        initialFocus={cancelRef}
        className="remove-from-ministry"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isSelf
              ? m.people_remove_own_from_ministry_title(names)
              : m.people_remove_from_ministry_title(names)}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {describeRemoval(names)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogBody className="space-y-4">
          {card.isLastLeader ? (
            <Alert role="status">
              <AlertDescription>
                {m.people_last_leader_warning(names)}
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor={`remove-message-${card.membershipId}`}>
              {m.people_remove_from_ministry_message_label()}
            </Label>
            <Textarea
              id={`remove-message-${card.membershipId}`}
              value={message}
              maxLength={MESSAGE_MAX_LENGTH}
              disabled={pending}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
          {failure?.kind === 'blocked' ? (
            <UpcomingAssignmentsAlert
              title={m.people_remove_blocked_title({ name: personName })}
              offTitle={m.people_remove_blocked_title_scheduling_off({
                name: personName,
              })}
              assignments={failure.assignments}
            />
          ) : null}
          {failure?.kind === 'message' ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          ) : null}
        </AlertDialogBody>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelRef} disabled={pending}>
            {m.people_access_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={confirm}
          >
            {pending ? <Spinner /> : null}
            {pending
              ? m.people_remove_from_ministry_pending()
              : m.people_remove_from_ministry_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
