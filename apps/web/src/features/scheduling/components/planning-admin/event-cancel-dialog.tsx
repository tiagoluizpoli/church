import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Ban } from 'lucide-react';
import { useEffect, useState } from 'react';
import { refreshPlanning } from './refresh-planning';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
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
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';
import { requestErrorMessage } from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

/** The reads a cancellation changes beyond planning and Schedules: notices and Volunteer reads. */
export const CANCELLATION_READERS = [
  ['notifications'],
  ['my-schedule'],
  ['my-ministry-schedule'],
  ['volunteer-dashboard'],
  ['assignment-detail'],
  ['availability-checks'],
  ['availability-check'],
] as const;

interface RefusalBody {
  error?: string;
}

export interface EventCancelDialogProps {
  cycleId: string;
  eventId: string;
  /** Cancels only this block through the nested endpoints. */
  eventTimeBlockId?: string;
  title: string;
  size?: 'touch' | 'icon-xs';
  /** Controlled from a row's ⋯ menu: the dialog opens with this and renders no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Irreversibly cancels a future scheduled Event of a Sent Cycle. Opening the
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
  const refreshCancelled = () =>
    refreshPlanning({ queryClient, cycleId, readers: CANCELLATION_READERS });
  // The scope has started: refresh so it shows read-only behind the refusal.
  const refreshWhenWindowClosed = (error: Error) => {
    if (
      isAxiosError<RefusalBody>(error) &&
      error.response?.data?.error === 'ADMIN_CANCELLATION_WINDOW_CLOSED'
    ) {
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
    onError: refreshWhenWindowClosed,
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
    onError: refreshWhenWindowClosed,
  });
  const impact = preview.data;
  const done = cancel.data;
  const word = m.cancellation_confirm_word();
  // The server's rule: trimmed, any letter case, nothing else.
  const typedMatches = typed.trim().toLowerCase() === word.toLowerCase();
  const error = cancel.error ?? preview.error;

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
          {done ? (
            <p className="font-medium text-sm" data-testid="event-cancel-done">
              {done.volunteerCount === 0
                ? m.event_cancel_done_none()
                : pluralMessage({
                    count: done.volunteerCount,
                    one: () => m.event_cancel_done_one(),
                    other: () =>
                      m.event_cancel_done_other({ count: done.volunteerCount }),
                  })}
            </p>
          ) : impact ? (
            <div
              className="space-y-3 text-sm"
              data-testid="event-cancel-impact"
            >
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
                  {impact.volunteerCount > 0
                    ? ` ${pluralMessage({
                        count: impact.ministryCount,
                        one: () => m.event_cancel_ministries_one(),
                        other: () =>
                          m.event_cancel_ministries_other({
                            count: impact.ministryCount,
                          }),
                      })}`
                    : null}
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
              <p className="font-medium text-destructive">
                {m.event_cancel_warning()}
              </p>
              <Label className="flex items-center gap-2">
                <Checkbox
                  checked={hide}
                  disabled={cancel.isPending}
                  onCheckedChange={(checked) => setHide(checked === true)}
                />
                {eventTimeBlockId
                  ? m.event_hide_block_action()
                  : m.event_hide_action()}
              </Label>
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
          ) : preview.isPending ? (
            <Pending label={m.event_cancel_loading()} className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </Pending>
          ) : null}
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
