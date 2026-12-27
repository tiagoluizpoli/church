import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Hourglass } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { PendingOwnershipTransferProps } from '@/features/core/people/components/person-access-tab.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import { peopleDetailQueryKey } from '@/shared/people/people-query-keys';
import { formatInstantOf } from '@/shared/utils/church-time';
import { peopleApi } from '@/utils/api-instances';

/** Refusals of Cancelar that a transfer already in effect gives. */
const MAYBE_IN_EFFECT = ['FORBIDDEN', 'OWNERSHIP_TRANSFER_NOT_PENDING'];

/** The pending Ownership Transfer on the Owner's and the receiver's tab: who, when, and Cancelar for the Owner. */
export function PendingOwnershipTransfer({
  id,
  memberId,
  isReceiver,
  transfer,
  onCancel,
}: PendingOwnershipTransferProps) {
  const { receiver, effectiveAt, canCancel } = transfer;
  const { name } = receiver;
  const { churchTimezone: timeZone } = useTimezone();
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const { refresh, closeIfStale } = useMembershipChange({ memberId });
  const when = formatInstantOf({ value: effectiveAt, timeZone });

  /** Reads the receiver now; one that can't be read isn't said to be the Owner. */
  const receiverIsOwner = async () => {
    const queryKey = peopleDetailQueryKey({
      churchId,
      memberId: receiver.memberId,
    });
    try {
      const person = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => peopleApi.getPerson(receiver.memberId),
        staleTime: 0,
        meta: { showsOwnError: true },
      });
      return person.churchAccess?.isOwner ?? false;
    } catch {
      return false;
    }
  };

  const cancel = useMutation({
    mutationFn: () =>
      peopleApi.cancelOwnershipTransfer(receiver.memberId, transfer.id),
    onMutate: onCancel,
    onSuccess: async () => {
      toast.success(m.person_transfer_cancelled_toast({ name }));
      await refresh();
    },
    onError: async (error) => {
      const { code } = readMembershipRefusal(error);
      if (MAYBE_IN_EFFECT.includes(code) && (await receiverIsOwner())) {
        toast.error(m.person_transfer_too_late({ name }));
        await refresh();
        return;
      }
      // Nothing to close: the refresh takes the line away.
      if (await closeIfStale({ code, close: () => undefined })) return;
      toast.error(m.people_access_failed());
    },
  });
  const { isPending } = cancel;

  return (
    <div className="surface-subtle workspace-panel flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2 text-sm">
        <Hourglass
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <p id={id} className="min-w-0">
          <span className="font-medium">
            {isReceiver
              ? m.person_transfer_pending_self({ when })
              : m.person_transfer_pending({ name, when })}
          </span>{' '}
          <span className="text-muted-foreground">
            {m.person_transfer_pending_until()}
          </span>
        </p>
      </div>
      {canCancel ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 max-md:w-full md:min-h-0"
          aria-label={m.person_transfer_cancel_named({ name })}
          disabled={isPending}
          onClick={() => cancel.mutate()}
        >
          {isPending ? <Spinner /> : null}
          {m.person_transfer_cancel()}
        </Button>
      ) : null}
    </div>
  );
}
