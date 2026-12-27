import { m } from '@church/i18n/messages';
import { addMilliseconds, now } from '@lunalabs/time';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type {
  TransferChangesProps,
  TransferOwnershipDialogProps,
} from '@/features/core/people/components/person-access-tab.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import { formatInstantOf } from '@/shared/utils/church-time';
import { peopleApi } from '@/utils/api-instances';

const HOUR_MS = 60 * 60 * 1000;

/** What changes for one of the two people. */
function TransferChanges({ who, changes }: TransferChangesProps) {
  const id = useId();
  return (
    <div className="surface-subtle workspace-panel space-y-2">
      <p id={id} className="font-medium text-sm">
        {who}
      </p>
      <ul
        aria-labelledby={id}
        className="list-disc space-y-1.5 ps-4 text-sm leading-snug marker:text-muted-foreground"
      >
        {changes.map((change) => (
          <li key={change}>{change}</li>
        ))}
      </ul>
    </div>
  );
}

/** Tornar Responsável: what changes for each of the two, and when; the wait and the email are the safety net. */
export function TransferOwnershipDialog({
  person,
  access,
  waitHours,
  open,
  onOpenChange,
}: TransferOwnershipDialogProps) {
  const { id: memberId, name } = person;
  const { churchTimezone: timeZone } = useTimezone();
  const { refresh, closeIfStale } = useMembershipChange({ memberId });
  const [failure, setFailure] = useState<string>();
  const close = () => onOpenChange(false);
  // An estimate: the server fixes the time when the transfer starts.
  const estimate = addMilliseconds({
    instant: now(),
    milliseconds: waitHours * HOUR_MS,
  });
  const when = formatInstantOf({ value: estimate, timeZone });
  const isAdmin = access.roles.some(({ role }) => role === 'admin');

  const start = useMutation({
    mutationFn: () => peopleApi.startOwnershipTransfer(memberId),
    onMutate: () => setFailure(undefined),
    onSuccess: async ({ effectiveAt }) => {
      const fixedAt = formatInstantOf({ value: effectiveAt, timeZone });
      toast.success(m.person_transfer_pending({ name, when: fixedAt }));
      close();
      await refresh();
    },
    onError: async (error) => {
      const { code } = readMembershipRefusal(error);
      if (await closeIfStale({ code, close })) return;
      setFailure(m.people_access_failed());
    },
  });
  const { isPending } = start;

  return (
    <ResponsiveFormSurface
      open={open}
      onOpenChange={onOpenChange}
      title={m.person_transfer_title({ name })}
      description={m.person_transfer_description({ when })}
      medium
      closeDisabled={isPending}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={isPending}
          >
            {m.people_access_cancel()}
          </Button>
          <Button
            type="button"
            onClick={() => start.mutate()}
            disabled={isPending}
          >
            {isPending ? <Spinner /> : null}
            {isPending ? m.people_access_saving() : m.person_transfer_action()}
          </Button>
        </>
      }
    >
      {/* The phone drawer's header has no bottom gap. */}
      <div className="grid gap-3 max-md:pt-3 md:grid-cols-2">
        <TransferChanges
          who={name}
          changes={[
            m.person_transfer_receiver_owner(),
            isAdmin
              ? m.person_transfer_receiver_admin()
              : m.person_transfer_receiver_keeps(),
          ]}
        />
        <TransferChanges
          who={m.person_transfer_you()}
          changes={[
            m.person_transfer_owner_admin(),
            m.person_transfer_owner_bills(),
            m.person_transfer_owner_back(),
          ]}
        />
      </div>
      {failure ? (
        <Alert variant="destructive" role="alert" className="max-md:mt-3">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
    </ResponsiveFormSurface>
  );
}
