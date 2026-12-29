import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type {
  DoneMessageInput,
  EventCancelDialogProps,
} from './event-cancel-dialog.types';
import { EventCancelMinistries } from './event-cancel-ministries';
import { refreshPlanning } from './refresh-planning';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useCalendarChangeReads } from '@/shared/components/calendar-change-reads';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

export type { EventCancelDialogProps } from './event-cancel-dialog.types';

/** A cancellation also sends notices. */
export const CANCELLATION_NOTICE_READS = { queryKey: ['notifications'] };

const REFRESHING_REFUSALS = new Set([
  'ADMIN_CANCELLATION_WINDOW_CLOSED',
  'ILLEGAL_STATE_TRANSITION',
]);

/** Who was told; while Scheduling is off, only that nobody was, and only when people were assigned. */
function doneMessage({ done, schedulingOff }: DoneMessageInput) {
  if (done.peopleAssignedNotTold) return m.event_cancel_done_nobody_told();
  if (schedulingOff) return m.event_cancel_done();
  if (done.volunteerCount === 0) return m.event_cancel_done_none();
  return pluralMessage({
    count: done.volunteerCount,
    one: () => m.event_cancel_done_one(),
    other: () => m.event_cancel_done_other({ count: done.volunteerCount }),
  });
}

/**
 * Irreversibly cancels a future scheduled Event of an Open Cycle. Opening the
 * dialog previews the impact (who is told now, open SwapRequests); confirm
 * stays disabled until the localized fixed word is typed, even with no
 * impact, and the success state shows the server's recalculated result.
 */
export function EventCancelDialog({
  cycleId,
  eventId,
  eventTimeBlockId,
  title,
  size = 'touch',
  open: openProp,
  onOpenChange,
}: EventCancelDialogProps) {
  const { churchTimezone } = useTimezone();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [typed, setTyped] = useState('');
  const [hide, setHide] = useState(false);
  const queryClient = useQueryClient();
  const { openEventCancelled } = useCalendarChangeReads();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const refreshCancelled = () =>
    refreshPlanning({
      queryClient,
      cycleId,
      reads: [CANCELLATION_NOTICE_READS, ...openEventCancelled],
    });
  // Started or changed elsewhere: refresh so the review drops "Cancelar",
  // which unmounts this dialog, so its reason goes in a toast too.
  const refreshWhenRefused = (error: Error) => {
    const code = requestErrorCode({ error });
    if (code && REFRESHING_REFUSALS.has(code)) {
      toast.error(requestErrorMessage(error));
      void refreshCancelled();
    }
  };
  const preview = useMutation({
    mutationFn: () =>
      eventTimeBlockId
        ? adminApi.previewPlanningEventTimeBlockCancellation(
            cycleId,
            eventId,
            eventTimeBlockId,
          )
        : adminApi.previewPlanningEventCancellation(cycleId, eventId),
    onError: refreshWhenRefused,
  });
  const cancel = useMutation({
    mutationFn: (confirmation: string) => {
      const body = { confirmation, ...(hide ? { hidden: true } : {}) };
      return eventTimeBlockId
        ? adminApi.cancelPlanningEventTimeBlock(
            cycleId,
            eventId,
            eventTimeBlockId,
            body,
          )
        : adminApi.cancelPlanningEvent(cycleId, eventId, body);
    },
    onError: refreshWhenRefused,
  });
  const impact = preview.data;
  const done = cancel.data;
  // While off the answer names nobody, so "nobody is scheduled" isn't known.
  const tellsNothing = impact?.peopleAssignedNotTold || schedulingOff;
  const word = m.cancellation_confirm_word();
  // The server's rule: trimmed, any letter case, nothing else.
  const typedMatches = typed.trim().toLowerCase() === word.toLowerCase();
  const error = cancel.error;

  // Opening previews the impact, whether the trigger or a row's menu opened it.
  useEffect(() => {
    if (open && preview.isIdle) preview.mutate();
  }, [open, preview]);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) return;
    // Refresh only once closed, so the success state stays readable.
    if (done) void refreshCancelled();
    setTyped('');
    setHide(false);
    preview.reset();
    cancel.reset();
  };

  const range =
    impact &&
    formatInstantRangeOf({
      start: impact.start,
      end: impact.end,
      timeZone: churchTimezone,
    });

  return (
    <>
      {openProp === undefined ? (
        <Button
          type="button"
          size={size}
          variant="ghost"
          aria-label={m.event_cancel_action_label({ title })}
          onClick={() => setOpen(true)}
        >
          <Ban className="size-3.5" />
          {size === 'touch'
            ? eventTimeBlockId
              ? m.event_cancel_block_action()
              : m.event_cancel_action()
            : null}
        </Button>
      ) : null}
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent data-testid="event-cancel-dialog">
          <DialogHeader>
            <DialogTitle>{m.event_cancel_title({ title })}</DialogTitle>
            {range ? (
              <DialogDescription>
                {m.event_cancel_scope({ range })}
              </DialogDescription>
            ) : null}
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {requestErrorMessage(error)}
            </p>
          ) : null}
          <DialogBody>
            {done ? (
              <p
                className="font-medium text-sm"
                data-testid="event-cancel-done"
              >
                {doneMessage({ done, schedulingOff })}
              </p>
            ) : impact ? (
              <div
                className="space-y-3 text-sm"
                data-testid="event-cancel-impact"
              >
                {impact.peopleAssignedNotTold ? (
                  <Alert role="status">
                    <AlertDescription>
                      {m.event_cancel_nobody_told()}
                    </AlertDescription>
                  </Alert>
                ) : null}
                {tellsNothing ? null : (
                  <ul className="space-y-1">
                    <li>
                      {impact.volunteerCount === 0
                        ? m.event_cancel_volunteers_none()
                        : pluralMessage({
                            count: impact.volunteerCount,
                            one: () => m.event_cancel_volunteers_one(),
                            other: () =>
                              m.event_cancel_volunteers_other({
                                count: impact.volunteerCount,
                              }),
                          })}
                      {impact.volunteerCount > 0 ? (
                        <>
                          {' '}
                          <EventCancelMinistries
                            // The server names every participant; only these are told.
                            names={impact.ministries
                              .filter((row) => row.volunteerCount > 0)
                              .map((row) => row.ministryName)}
                            volunteerCount={impact.volunteerCount}
                          />
                        </>
                      ) : null}
                    </li>
                    {impact.openSwapRequestCount > 0 ? (
                      <li>
                        {pluralMessage({
                          count: impact.openSwapRequestCount,
                          one: () => m.event_cancel_swap_requests_one(),
                          other: () =>
                            m.event_cancel_swap_requests_other({
                              count: impact.openSwapRequestCount,
                            }),
                        })}
                      </li>
                    ) : null}
                  </ul>
                )}
                <p className="font-medium text-destructive">
                  {m.event_cancel_warning()}
                </p>
                <div>
                  <Label className="flex items-center gap-2 max-md:min-h-11">
                    <Checkbox
                      checked={hide}
                      disabled={cancel.isPending}
                      onCheckedChange={(checked) => setHide(checked === true)}
                    />
                    {eventTimeBlockId
                      ? m.event_hide_block_action()
                      : m.event_hide_action()}
                  </Label>
                  {schedulingOff ? null : (
                    <p className="ps-6 text-muted-foreground text-xs">
                      {m.event_hide_hint()}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="event-cancel-confirmation">
                    {m.event_cancel_confirm_label({ word })}
                  </Label>
                  <Input
                    id="event-cancel-confirmation"
                    autoComplete="off"
                    value={typed}
                    onChange={(changed) => setTyped(changed.target.value)}
                  />
                </div>
              </div>
            ) : preview.isError ? (
              <RetryAlert
                message={requestErrorMessage(preview.error)}
                testId="event-cancel-preview-error"
                onRetry={() => preview.mutate()}
              />
            ) : preview.isPending ? (
              <Pending
                label={
                  schedulingOff
                    ? m.event_editor_loading()
                    : m.event_cancel_loading()
                }
                className="space-y-2"
              >
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </Pending>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {done
                ? m.event_cancel_done_close()
                : eventTimeBlockId
                  ? m.event_cancel_block_keep()
                  : m.event_cancel_keep()}
            </DialogClose>
            {impact && !done ? (
              <Button
                type="button"
                variant="destructive"
                disabled={!typedMatches || cancel.isPending}
                onClick={() => cancel.mutate(typed)}
              >
                {cancel.isPending ? <Spinner /> : null}
                {cancel.isPending
                  ? m.event_cancel_confirming()
                  : eventTimeBlockId
                    ? m.event_cancel_block_confirm()
                    : m.event_cancel_confirm()}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
