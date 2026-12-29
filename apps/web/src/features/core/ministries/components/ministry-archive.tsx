import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { useId, useState } from 'react';
import { toast } from 'sonner';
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
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { ArchiveBlocker } from '@/features/core/ministries/components/archive-blockers.types';
import type {
  ArchiveRefusal,
  CycleBlocker,
  MinistryArchiveProps,
} from '@/features/core/ministries/components/ministry-archive.types';
import type { ArchiveMinistry409 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { ModuleTurnOnHint } from '@/shared/components/module-turn-on-hint';
import { UnendedEventsWaysOut } from '@/shared/components/unended-events-ways-out';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { INVITATIONS_QUERY_KEY } from '@/shared/invitations/invitations-query-key';
import { invalidateMinistryReads } from '@/shared/queries/ministry-queries';
import { adminApi } from '@/utils/api-instances';

const isCycleBlocker = (blocker: ArchiveBlocker): blocker is CycleBlocker =>
  blocker.kind === 'cycle';

/** The Cycles with Events the Ministry still serves; while Scheduling is off, with no link into it. */
function MinistryInUse({ blockers }: ArchiveRefusal) {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  if (schedulingOff) {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p className="text-destructive">{m.ministry_in_use_scheduling_off()}</p>
        <ul
          aria-label={m.ministry_archive_blockers_label()}
          className="list-disc space-y-1 ps-5"
        >
          {blockers.map(({ cycleId, cycleName }) => (
            <li key={cycleId}>{cycleName}</li>
          ))}
        </ul>
        <UnendedEventsWaysOut />
        <p>{m.ministry_in_use_turn_on()}</p>
        <ModuleTurnOnHint />
      </div>
    );
  }
  return (
    <div role="alert" className="space-y-2 text-sm">
      <p className="text-destructive">{m.error_ministry_in_use()}</p>
      <ul
        aria-label={m.ministry_archive_blockers_label()}
        className="list-disc space-y-1 ps-5"
      >
        {blockers.map((blocker) => (
          <li key={blocker.cycleId} className="space-y-1">
            <Link
              to="/app/schedules/$ministryId/$cycleId"
              params={{
                ministryId: blocker.ministryId,
                cycleId: blocker.cycleId,
              }}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-3"
            >
              {blocker.cycleName}
              <span className="sr-only"> {m.sectors_opens_new_tab()}</span>
            </Link>
            <p>
              {blocker.held
                ? m.ministry_in_use_held()
                : m.ministry_in_use_free()}
            </p>
          </li>
        ))}
      </ul>
      <UnendedEventsWaysOut />
    </div>
  );
}

/** Archive + confirmation; a 409 lists the blocking Cycles to resolve first. */
export function MinistryArchive({
  ministryId,
  name,
  hasSchedules,
}: MinistryArchiveProps) {
  const headingId = useId();
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<ArchiveRefusal | 'failed' | null>(
    null,
  );

  const archive = async () => {
    setPending(true);
    try {
      await adminApi.archiveMinistry(ministryId);
      // Archived: a name typed beside it has nothing left to be saved to.
      await navigate({ to: '/app/ministries', ignoreBlocker: true });
      await invalidateMinistryReads({ queryClient });
      // The archive revoked the Ministry's pending offers server-side.
      await queryClient.invalidateQueries({
        queryKey: [...INVITATIONS_QUERY_KEY, churchId],
      });
      toast.success(m.ministry_archived_toast());
    } catch (error) {
      const body = isAxiosError<ArchiveMinistry409>(error)
        ? error.response?.data
        : undefined;
      setRefusal(
        body?.error === 'MINISTRY_IN_USE'
          ? { blockers: (body.blockers ?? []).filter(isCycleBlocker) }
          : 'failed',
      );
      setOpen(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3">
      <h3 id={headingId} className="workspace-section-title">
        {m.ministry_archive_title()}
      </h3>
      <p className="max-w-[72ch] text-muted-foreground text-sm">
        {hasSchedules
          ? m.ministry_archive_hint()
          : m.ministry_archive_hint_no_schedules()}
      </p>
      {refusal === 'failed' ? (
        <p role="alert" className="text-destructive text-sm">
          {m.ministry_archive_failed()}
        </p>
      ) : null}
      {refusal && refusal !== 'failed' ? (
        <MinistryInUse blockers={refusal.blockers} />
      ) : null}
      <Button variant="destructive" onClick={() => setOpen(true)}>
        {m.ministry_archive_open()}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.ministry_archive_dialog_title({ name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {hasSchedules
                ? m.ministry_archive_description()
                : m.ministry_archive_description_no_schedules()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {m.ministries_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={archive}
            >
              {pending ? <Spinner /> : null}
              {pending
                ? m.ministry_archive_archiving()
                : m.ministry_archive_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
