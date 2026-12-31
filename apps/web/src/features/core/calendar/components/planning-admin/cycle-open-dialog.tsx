import '@/components/dialog-list-fade.css';
import { m } from '@church/i18n/messages';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { announceStateConflict } from './announce-state-conflict';
import type {
  CycleOpenActionProps,
  CycleOpenDialogProps,
  RefusalBody,
  RefusalInput,
  RefusalMessageInput,
} from './cycle-open-dialog.types';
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
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useCalendarChangeReads } from '@/shared/components/calendar-change-reads';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { pluralMessage } from '@/shared/utils/plural';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

/** Open Cycle, disabled with its reason while the Draft is empty. */
export function CycleOpenAction({
  cycleId,
  cycleName,
  eventCount,
}: CycleOpenActionProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const isEmpty = eventCount === 0;
  return (
    <div className="flex flex-col gap-1 sm:items-end">
      <Button
        type="button"
        data-testid="open-cycle-button"
        disabled={isEmpty}
        aria-describedby={isEmpty ? 'open-cycle-empty-reason' : undefined}
        onClick={() => setIsConfirming(true)}
      >
        {m.cycle_review_open()}
      </Button>
      {isEmpty ? (
        <p
          id="open-cycle-empty-reason"
          className="text-muted-foreground text-xs"
        >
          {m.error_empty_cycle()}
        </p>
      ) : null}
      {isConfirming ? (
        <CycleOpenDialog
          cycleId={cycleId}
          cycleName={cycleName}
          onClose={() => setIsConfirming(false)}
        />
      ) : null}
    </div>
  );
}

/** The Events a 409 INVALID_CYCLE_EVENTS names for repair, if any. */
function invalidEventsOf({ error }: RefusalInput) {
  if (!isAxiosError(error)) return [];
  return (error.response?.data as RefusalBody | undefined)?.invalidEvents ?? [];
}

const SUMMARY_CONFLICT_STATUS = 409;
const FIRST_SERVER_ERROR_STATUS = 500;
const RECOVERABLE_SUMMARY_STATUSES = new Set([408, 429]);

function isSummaryStateConflict({ error }: RefusalInput) {
  if (!isAxiosError<RefusalBody>(error)) return false;
  const { response } = error;
  return (
    response?.status === SUMMARY_CONFLICT_STATUS &&
    response.data?.error === 'ILLEGAL_STATE_TRANSITION'
  );
}

function isRecoverableSummaryError({ error }: RefusalInput) {
  if (!isAxiosError(error) || !error.response) return true;
  const { status } = error.response;
  return (
    status >= FIRST_SERVER_ERROR_STATUS ||
    RECOVERABLE_SUMMARY_STATUSES.has(status)
  );
}

/** Turning Scheduling on doesn't open such a Draft either, so this never offers it. */
const STAFFED_DRAFT = 'DRAFT_STAFFING_RECONCILIATION_REQUIRED';

function refusalMessage({ error, schedulingOff }: RefusalMessageInput) {
  if (schedulingOff && requestErrorCode({ error }) === STAFFED_DRAFT) {
    return m.cycle_open_old_preparation();
  }
  return isAxiosError(error) && error.response
    ? requestErrorMessage(error)
    : m.cycle_open_failed();
}

function prefillMessage(count: number) {
  if (count === 0) return m.cycle_open_prefill_zero();
  return pluralMessage({
    count,
    one: m.cycle_open_prefill_one,
    other: () => m.cycle_open_prefill_other({ count }),
  });
}

/**
 * Confirms Open Cycle with advisory counts: Open rechecks everything
 * itself. A failure keeps the dialog for retry; a refusal refreshes the
 * authoritative Cycle first.
 */
export function CycleOpenDialog({
  cycleId,
  cycleName,
  onClose,
}: CycleOpenDialogProps) {
  const queryClient = useQueryClient();
  const { cycleOpened } = useCalendarChangeReads();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const summary = useQuery({
    queryKey: ['cycle-open-summary', cycleId],
    queryFn: () => adminApi.getCycleOpenSummary(cycleId),
    meta: { showsOwnError: true },
    gcTime: 0,
  });
  const refreshCycle = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cycle-details', cycleId] }),
        queryClient.invalidateQueries({ queryKey: ['cycles'] }),
      ]),
    [queryClient, cycleId],
  );
  useEffect(() => {
    if (isSummaryStateConflict({ error: summary.error })) {
      void refreshCycle();
    }
  }, [summary.error, refreshCycle]);
  const opening = useMutation({
    mutationFn: () => adminApi.openCycle(cycleId),
    onError: async (error) => {
      // A refusal may come from a state this page has not seen yet.
      announceStateConflict({ error });
      await Promise.all([refreshCycle(), summary.refetch()]);
    },
    onSuccess: async () => {
      await Promise.all([
        refreshCycle(),
        // Open Cycles now appear in every leader's Schedules.
        ...cycleOpened.map((filters) => queryClient.invalidateQueries(filters)),
      ]);
      toast.success(
        schedulingOff
          ? m.cycle_open_success_scheduling_off()
          : m.cycle_open_success(),
      );
      onClose();
    },
  });
  const canRetrySummary =
    summary.isError && isRecoverableSummaryError({ error: summary.error });
  const invalidEvents = invalidEventsOf({
    error: opening.error ?? summary.error,
  });

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !opening.isPending) onClose();
      }}
    >
      <AlertDialogContent
        data-testid="cycle-open-dialog"
        className="data-[size=default]:sm:max-w-2xl"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {schedulingOff
              ? m.cycle_open_title_scheduling_off({ cycleName })
              : m.cycle_open_title({ cycleName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {schedulingOff
              ? m.cycle_open_irreversible_scheduling_off()
              : m.cycle_open_irreversible()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogBody className="dialog-list-fade grid gap-4 md:max-h-96">
          {summary.isPending ? (
            <Pending
              label={
                schedulingOff
                  ? m.cycle_open_summary_loading_scheduling_off()
                  : m.cycle_open_summary_loading()
              }
              className="space-y-2"
            >
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </Pending>
          ) : canRetrySummary ? (
            <RetryAlert
              message={m.cycle_open_summary_error()}
              testId="cycle-open-summary-error"
              onRetry={() => summary.refetch()}
              disabled={summary.isFetching}
            />
          ) : summary.data ? (
            <ul className="space-y-1 text-sm" data-testid="cycle-open-summary">
              <li>
                {pluralMessage({
                  count: summary.data.eventCount,
                  one: m.cycle_open_events_one,
                  other: () =>
                    m.cycle_open_events_other({
                      count: summary.data.eventCount,
                    }),
                })}
              </li>
              {schedulingOff ? null : (
                <li>{prefillMessage(summary.data.prefilledMinistryCount)}</li>
              )}
            </ul>
          ) : null}
          {opening.isError || (summary.isError && !canRetrySummary) ? (
            <div
              className="space-y-1 text-destructive text-sm"
              role="alert"
              data-testid="cycle-open-error"
            >
              <p>
                {refusalMessage({
                  error: opening.error ?? summary.error,
                  schedulingOff,
                })}
              </p>
              {invalidEvents.length > 0 ? (
                <ul className="list-disc ps-5 md:columns-2 md:gap-8">
                  {invalidEvents.map((invalid) => (
                    <li key={invalid.id}>{invalid.title}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </AlertDialogBody>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={opening.isPending}>
            {m.cycle_open_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={
              opening.isPending || !summary.isSuccess || summary.isFetching
            }
            data-testid="confirm-cycle-open-button"
            onClick={(event) => {
              // Keep the dialog open until the mutation settles.
              event.preventDefault();
              if (summary.isSuccess && !summary.isFetching) opening.mutate();
            }}
          >
            {opening.isPending ? <Spinner /> : null}
            {opening.isPending
              ? m.cycle_review_opening()
              : m.cycle_review_open()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
