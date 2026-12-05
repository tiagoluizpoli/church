import { m } from '@church/i18n/messages';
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
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { UpcomingAssignmentsAlert } from '@/features/people/components/upcoming-assignments-alert';
import {
  type MembershipFailure,
  readMembershipRefusal,
  useMembershipChange,
} from '@/features/people/use-membership-change';
import type { GetPerson200MinistriesItem } from '@/infrastructure/api/churchAPI.schemas';
import { peopleApi } from '@/utils/api-instances';

/** The server's bound on the remover's message. */
const MESSAGE_MAX_LENGTH = 500;

interface RemoveFromMinistryDialogProps {
  memberId: string;
  personName: string;
  card: GetPerson200MinistriesItem;
  /** The caller removing their own membership, which can shrink what they may see. */
  isSelf: boolean;
}

/** Remove from a Ministry behind a confirmation; the server decides who may and what blocks it. */
export function RemoveFromMinistryDialog({
  memberId,
  personName,
  card,
  isSelf,
}: RemoveFromMinistryDialogProps) {
  const { refresh, afterSelfReduction, closeIfStale } = useMembershipChange({
    memberId,
  });
  const [open, setOpen] = useState(false);
  const closeDialog = () => setOpen(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MembershipFailure | null>(null);
  const [message, setMessage] = useState('');
  // Cancel stays the safe first stop; focusing the optional field would open a phone keyboard.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const names = { name: personName, ministry: card.ministryName };

  const start = () => {
    setFailure(null);
    setMessage('');
    setOpen(true);
  };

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
      setOpen(false);
      toast.success(m.people_removed_from_ministry_toast(names));
      await (isSelf ? afterSelfReduction() : refresh());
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
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={m.people_remove_from_ministry_label(names)}
        onClick={start}
      >
        {m.people_remove_from_ministry({ ministry: card.ministryName })}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => !pending && setOpen(next)}
      >
        <AlertDialogContent initialFocus={cancelRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.people_remove_from_ministry_title(names)}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.people_remove_from_ministry_description(names)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogBody className="space-y-4">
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
    </>
  );
}
