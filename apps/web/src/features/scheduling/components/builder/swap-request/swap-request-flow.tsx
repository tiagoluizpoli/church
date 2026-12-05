import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, Info, UserRoundCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import './swap-request.css';
import type {
  LeaderSwapRequest,
  SwapRequestProps,
} from './swap-request-balloon.types';
import { useSwapRequestBoard } from './swap-request-context';
import type {
  SwapRequestFlowProps,
  SwapRequestFlowState,
} from './swap-request-flow.types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { CYCLE_BUILDER_QUERY_KEY } from '@/features/scheduling/hooks/use-cycle-builder';
import { startsIn } from '@/features/volunteers/lib/assignment-day-label';
import {
  isConflict,
  isStaleRequest,
} from '@/features/volunteers/lib/http-status';
import { showUndoToast } from '@/shared/components/undo-toast';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  formatInstantOf,
  formatInstantRangeOf,
} from '@/shared/utils/church-time';
import { adminApi } from '@/utils/api-instances';

export const firstName = (name: string) => name.split(' ')[0] ?? name;

/** "em 3 dias", "em 5 horas"; empty once the Shift has started. */
export function useStartsIn(request: LeaderSwapRequest): string {
  const { churchTimezone: timeZone } = useTimezone();
  return startsIn({ startTime: request.startsAt, timeZone }) ?? '';
}

export function useSwapRequestFlow(
  request: LeaderSwapRequest,
): SwapRequestFlowState {
  const [step, setStep] = useState<'request' | 'keep'>('request');
  const [draft, setDraft] = useState('');
  return { request, step, setStep, draft, setDraft };
}

export function swapRequestFlowTitle({ request, step }: SwapRequestFlowState) {
  return step === 'keep'
    ? m.swap_board_keep_title({ name: firstName(request.volunteerName) })
    : m.swap_board_title();
}

const SWAP_QUERY_KEYS = [
  ['ministry-swap-requests'],
  CYCLE_BUILDER_QUERY_KEY,
  ['prepare-schedules'],
  ['assignment-detail'],
];

function Facts({ request }: SwapRequestProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const soon = useStartsIn(request);
  const when = formatInstantRangeOf({
    start: request.startsAt,
    end: request.endsAt,
    timeZone,
  });
  return (
    <div>
      <p className="font-semibold">{request.volunteerName}</p>
      <p className="text-muted-foreground">
        {m.swap_board_spot({
          sector: request.sectorName,
          role: request.roleName,
          event: request.eventTitle,
        })}
      </p>
      <p className="text-muted-foreground">
        {soon ? m.swap_board_when({ when, soon }) : when}
      </p>
    </div>
  );
}

function LookingMark({ request }: SwapRequestProps) {
  const { ministryId } = useSwapRequestBoard();
  const { churchTimezone: timeZone } = useTimezone();
  const queryClient = useQueryClient();
  const { looking } = request;
  const mine = Boolean(looking?.isMine);
  const mark = useMutation({
    mutationFn: () =>
      mine
        ? adminApi.unmarkSwapRequest(ministryId, request.id)
        : adminApi.markSwapRequest(ministryId, request.id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['ministry-swap-requests'] }),
  });
  const hint = looking
    ? looking.isMine
      ? m.swap_board_mark_hint_mine()
      : m.swap_board_mark_hint_other({
          name: looking.name,
          since: formatInstantOf({ value: looking.since, timeZone }),
        })
    : m.swap_board_mark_hint({ name: firstName(request.volunteerName) });
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs">{hint}</p>
        <Button
          type="button"
          variant={mine ? 'secondary' : 'ghost'}
          aria-pressed={mine}
          disabled={mark.isPending}
          onClick={() => mark.mutate()}
        >
          {mark.isPending ? <Spinner /> : <Eye />}
          {mine
            ? m.swap_board_mark_mine()
            : looking
              ? m.swap_board_mark_take_over()
              : m.swap_board_mark()}
        </Button>
      </div>
      {mark.isError ? (
        <p role="alert" className="text-destructive text-xs">
          {m.swap_board_mark_error()}
        </p>
      ) : null}
    </div>
  );
}

function KeepStep({ flow }: SwapRequestFlowProps) {
  const { ministryId, onCloseSwapRequest, onOpenSwapRequest } =
    useSwapRequestBoard();
  const queryClient = useQueryClient();
  const { request, draft, setDraft, setStep } = flow;
  const first = firstName(request.volunteerName);
  const refresh = () =>
    Promise.all(
      SWAP_QUERY_KEYS.map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  // Runs after the balloon closed, so it lives outside this step's mutation.
  const undo = async (undoKey: string) => {
    try {
      await adminApi.undoSwapRequest(ministryId, request.id, { undoKey });
      onOpenSwapRequest(request.id);
    } catch (error) {
      toast.error(
        isConflict(error)
          ? m.swap_board_undo_refused()
          : m.swap_board_undo_error(),
      );
    } finally {
      await refresh();
    }
  };
  const keep = useMutation({
    mutationFn: () =>
      adminApi.keepSwapRequest(ministryId, request.id, {
        reply: draft.trim() || undefined,
      }),
    onSuccess: ({ undoKey, endsAt }) => {
      showUndoToast({
        message: m.swap_board_kept_toast({ name: first }),
        recipients: [request.volunteerName],
        endsAt,
        onUndo: () => void undo(undoKey),
      });
      onCloseSwapRequest();
    },
    // A stale request (409/404): say so, close, and refetch so the board shows the current state.
    onError: (error) => {
      if (!isStaleRequest(error)) return;
      toast.error(m.swap_board_keep_stale());
      onCloseSwapRequest();
    },
    onSettled: refresh,
  });
  const messageId = `swap-keep-message-${request.id}`;
  return (
    <div className="space-y-4">
      <Facts request={request} />
      <p>{m.swap_board_keep_body({ name: first })}</p>
      <div className="space-y-1.5">
        <Label htmlFor={messageId}>
          {m.swap_board_message_label({ name: first })}
        </Label>
        <Textarea
          id={messageId}
          rows={2}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>
      {keep.isError &&
      !isConflict(keep.error) &&
      !isStaleRequest(keep.error) ? (
        <p role="alert" className="text-destructive text-sm">
          {m.swap_board_keep_error()}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setStep('request')}
        >
          {m.swap_board_back()}
        </Button>
        <Button
          type="button"
          disabled={keep.isPending}
          onClick={() => keep.mutate()}
        >
          {keep.isPending ? <Spinner /> : null}
          {m.swap_board_keep_action({ name: first })}
        </Button>
      </div>
    </div>
  );
}

/** The balloon's (or phone sheet's) body: the request with Manter and the mark, or the Manter step. */
export function SwapRequestFlow({ flow }: SwapRequestFlowProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const { request, step, setStep } = flow;
  if (step === 'keep') return <KeepStep flow={flow} />;
  const first = firstName(request.volunteerName);
  return (
    <div className="space-y-4" data-testid="swap-request-balloon">
      <Facts request={request} />
      {request.note ? (
        <figure className="space-y-1">
          <blockquote className="radius-surface bg-muted px-3 py-2">
            {m.swap_board_reason({ reason: request.note })}
          </blockquote>
          <figcaption className="text-muted-foreground text-xs">
            {m.swap_board_raised({
              when: formatInstantOf({ value: request.raisedAt, timeZone }),
            })}
          </figcaption>
        </figure>
      ) : null}
      {request.earlierKeptAt ? (
        <p className="flex items-start gap-1.5 text-muted-foreground text-xs">
          <Info
            className="swap-request-info-icon size-3.5 shrink-0"
            aria-hidden
          />
          {m.swap_board_earlier_kept({
            date: formatInstantOf({ value: request.earlierKeptAt, timeZone }),
          })}
        </p>
      ) : null}
      <Button type="button" variant="outline" onClick={() => setStep('keep')}>
        <UserRoundCheck />
        {m.swap_board_keep_action({ name: first })}
      </Button>
      <LookingMark request={request} />
    </div>
  );
}
