import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Eye, Info, UserRoundCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import './swap-request.css';
import type {
  LeaderSwapRequest,
  SwapRequestFacts,
  SwapRequestFactsProps,
  SwapRequestProps,
} from './swap-request-balloon.types';
import { useSwapRequestBoard } from './swap-request-context';
import type {
  SwapRequestFlowProps,
  SwapRequestFlowState,
  UseSwapRequestDraftInput,
} from './swap-request-flow.types';
import { DeletedAccountName } from '@/components/deleted-account-name';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { CYCLE_BUILDER_QUERY_KEY } from '@/features/scheduling/hooks/use-cycle-builder';
import { startsIn } from '@/features/scheduling/volunteers/lib/assignment-day-label';
import { useMediaQuery, XL_MEDIA_QUERY } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { showUndoToast } from '@/shared/components/undo-toast';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  formatInstantOf,
  formatInstantRangeOf,
} from '@/shared/utils/church-time';
import {
  isConflict,
  isHardConstraint,
  isStaleRequest,
} from '@/shared/utils/http-status';
import { adminApi } from '@/utils/api-instances';

/** A null name: the Person deleted their account (spec #1545), read whole. */
export const firstName = (name: string | null) =>
  name === null ? m.person_deleted_account() : (name.split(' ')[0] ?? name);

/** Who an undo toast says will be told: never a deleted account. */
const toldOf = (names: (string | null)[]) =>
  names.flatMap((name) => (name === null ? [] : [name]));

/** "em 3 dias", "em 5 horas"; empty once the Shift has started. */
export function useStartsIn(
  request: Pick<SwapRequestFacts, 'startsAt'>,
): string {
  const { churchTimezone: timeZone } = useTimezone();
  return startsIn({ startTime: request.startsAt, timeZone }) ?? '';
}

/** The open request's step and pick, kept on the board so the cell's picker can cover it. */
export function useSwapRequestFlow(
  request: LeaderSwapRequest,
): SwapRequestFlowState {
  const { step, setStep, pick, setPick, clearDrafts } = useSwapRequestBoard();
  return {
    request,
    step,
    setStep,
    pick,
    setPick,
    clearDrafts: () => clearDrafts(request.id),
  };
}

/** A message kept across steps until resolved; typing re-renders only its own step, never the board. */
function useSwapRequestDraft({ requestId, field }: UseSwapRequestDraftInput) {
  const { drafts, setDraft } = useSwapRequestBoard();
  const [value, setValue] = useState(
    () => drafts.get(requestId)?.[field] ?? '',
  );
  const update = (next: string) => {
    setValue(next);
    setDraft({ requestId, patch: { [field]: next } });
  };
  return [value, update] as const;
}

export function swapRequestFlowTitle({ request, step }: SwapRequestFlowState) {
  const name = firstName(request.volunteerName);
  if (step === 'keep') return m.swap_board_keep_title({ name });
  // Choosing who comes in and confirming are one cover: the phone sheet says so while it lists.
  if (step === 'covering' || step === 'confirm')
    return m.swap_board_cover_title({ name });
  return m.swap_board_title();
}

const SWAP_QUERY_KEYS = [
  ['ministry-swap-requests'],
  CYCLE_BUILDER_QUERY_KEY,
  ['prepare-schedules'],
  ['assignment-detail'],
  ['ministry-swap-request'],
];

/** Who, where and when; shared by the open request and its read-only outcome. */
export function Facts({ request }: SwapRequestFactsProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const soon = useStartsIn(request);
  const when = formatInstantRangeOf({
    start: request.startsAt,
    end: request.endsAt,
    timeZone,
  });
  return (
    <div>
      <p className="font-semibold">
        {request.volunteerName ?? <DeletedAccountName />}
      </p>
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
  const { ministryId, onStale } = useSwapRequestBoard();
  const { churchTimezone: timeZone } = useTimezone();
  const queryClient = useQueryClient();
  const { looking } = request;
  const mine = Boolean(looking?.isMine);
  // 14px small print in the phone sheet, 12px in the desktop balloon.
  const small = useFormControlSize() === 'touch' ? 'text-sm' : 'text-xs';
  const settle = {
    // Someone resolved it meanwhile: show what happened instead.
    onError: (error: unknown) => {
      if (isStaleRequest(error)) onStale(request.id);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['ministry-swap-requests'] }),
  };
  const mark = useMutation({
    mutationFn: () =>
      mine
        ? adminApi.unmarkSwapRequest(ministryId, request.id)
        : // No `shared`: the server keeps or starts the sharing choice.
          adminApi.markSwapRequest(ministryId, request.id, {}),
    ...settle,
  });
  const share = useMutation({
    mutationFn: (shared: boolean) =>
      adminApi.markSwapRequest(ministryId, request.id, { shared }),
    ...settle,
  });
  const first = firstName(request.volunteerName);
  const shareId = `swap-share-${request.id}`;
  // A tick in flight already reads as the new choice.
  const shared = share.isPending ? share.variables : Boolean(looking?.shared);
  const since = looking
    ? formatInstantOf({ value: looking.since, timeZone })
    : '';
  const hint = !looking
    ? m.swap_board_mark_hint({ name: first })
    : looking.isMine
      ? shared
        ? m.swap_board_mark_hint_mine_shared({ name: first })
        : m.swap_board_mark_hint_mine({ name: first })
      : looking.shared
        ? m.swap_board_mark_hint_other_shared({
            name: looking.name ?? m.person_deleted_account(),
            since,
            requester: first,
          })
        : m.swap_board_mark_hint_other({
            name: looking.name ?? m.person_deleted_account(),
            since,
          });
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between gap-3">
        <p className={cn('text-muted-foreground', small)}>{hint}</p>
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
      {mine ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id={shareId}
            checked={shared}
            disabled={share.isPending || mark.isPending}
            onCheckedChange={(checked) => share.mutate(checked === true)}
          />
          <Label htmlFor={shareId} className={small}>
            {m.swap_board_mark_share({ name: first })}
          </Label>
        </div>
      ) : null}
      {[mark, share].some(
        (mutation) => mutation.isError && !isStaleRequest(mutation.error),
      ) ? (
        <p role="alert" className="text-destructive text-xs">
          {m.swap_board_mark_error()}
        </p>
      ) : null}
    </div>
  );
}

/** Refetches what a resolve or its undo changes, and undoes one by its window's key. */
function useSwapRequestUndo({ request }: SwapRequestProps) {
  const { ministryId, onOpenSwapRequest, covered, setCovered } =
    useSwapRequestBoard();
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(
      SWAP_QUERY_KEYS.map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  // Runs after the balloon closed, so it lives outside the step's mutation.
  const undo = async (undoKey: string) => {
    let reopened = false;
    try {
      await adminApi.undoSwapRequest(ministryId, request.id, { undoKey });
      for (const [shiftRequirementId, spot] of covered)
        if (spot.requestId === request.id)
          setCovered({ shiftRequirementId, spot: null });
      reopened = true;
    } catch (error) {
      toast.error(
        isConflict(error)
          ? m.swap_board_undo_refused()
          : m.swap_board_undo_error(),
      );
    }
    await refresh();
    // After the list is read again, so the reopened request opens as open, not as its outcome.
    if (reopened) onOpenSwapRequest(request.id);
  };
  return { refresh, undo };
}

function KeepStep({ flow }: SwapRequestFlowProps) {
  const { ministryId, onCloseSwapRequest, onStale } = useSwapRequestBoard();
  const { request, setStep } = flow;
  const [draft, setDraft] = useSwapRequestDraft({
    requestId: request.id,
    field: 'reply',
  });
  const { refresh, undo } = useSwapRequestUndo({ request });
  const first = firstName(request.volunteerName);
  const keep = useMutation({
    mutationFn: () =>
      adminApi.keepSwapRequest(ministryId, request.id, {
        reply: draft.trim() || undefined,
      }),
    onSuccess: ({ undoKey, endsAt }) => {
      showUndoToast({
        message: m.swap_board_kept_toast({ name: first }),
        recipients: toldOf([request.volunteerName]),
        endsAt,
        onUndo: () => void undo(undoKey),
      });
      onCloseSwapRequest();
    },
    // Someone else resolved it, or the Volunteer withdrew (409/404): show what happened.
    onError: (error) => {
      if (isStaleRequest(error)) onStale(request.id);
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

/** While covering: one line on the chip; the cell's picker chooses, or Só tirar leaves it open. */
export function CoveringStrip({ flow }: SwapRequestFlowProps) {
  const { request, setStep, setPick } = flow;
  // The rail sits beside the board from xl; narrower, it stacks under it.
  const railBeside = useMediaQuery(XL_MEDIA_QUERY);
  const name = firstName(request.volunteerName);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ArrowLeftRight className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1 font-semibold">
        {railBeside
          ? m.swap_board_cover_strip_beside({ name })
          : m.swap_board_cover_strip_below({ name })}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setStep('request')}
      >
        {m.swap_board_back()}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setPick(null);
          setStep('confirm');
        }}
      >
        {m.swap_board_cover_only_remove()}
      </Button>
    </div>
  );
}

/** While covering in the phone sheet: the board's rail (ranked, with Escolher) moves in here. */
function SheetCovering({ flow }: SwapRequestFlowProps) {
  const { setSheetRail } = useSwapRequestBoard();
  const { setStep, setPick } = flow;
  return (
    <div className="space-y-3">
      <div
        ref={setSheetRail}
        tabIndex={-1}
        data-swap-sheet-rail
        className="swap-request-sheet-rail outline-none"
      />
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => {
          setPick(null);
          setStep('confirm');
        }}
      >
        {m.swap_board_cover_only_remove()}
      </Button>
    </div>
  );
}

function ConfirmStep({ flow }: SwapRequestFlowProps) {
  const { ministryId, onCloseSwapRequest, onCovered, onStale } =
    useSwapRequestBoard();
  const { churchTimezone: timeZone } = useTimezone();
  const { request, pick, setStep, setPick, clearDrafts } = flow;
  const [draft, setDraft] = useSwapRequestDraft({
    requestId: request.id,
    field: 'reply',
  });
  const [placedDraft, setPlacedDraft] = useSwapRequestDraft({
    requestId: request.id,
    field: 'placed',
  });
  const { refresh, undo } = useSwapRequestUndo({ request });
  const first = firstName(request.volunteerName);
  const replacement = pick ? firstName(pick.volunteerName) : undefined;
  const when = formatInstantRangeOf({
    start: request.startsAt,
    end: request.endsAt,
    timeZone,
  });
  const cover = useMutation({
    mutationFn: () =>
      adminApi.coverSwapRequest(ministryId, request.id, {
        replacementVolunteerId: pick?.volunteerId,
        reply: draft.trim() || undefined,
        placedMessage: pick ? placedDraft.trim() || undefined : undefined,
      }),
    onSuccess: ({ undoKey, endsAt }) => {
      showUndoToast({
        message: replacement
          ? m.swap_board_covered_toast({ name: first, replacement })
          : m.swap_board_removed_toast({ name: first }),
        recipients: toldOf(
          pick
            ? [request.volunteerName, pick.volunteerName]
            : [request.volunteerName],
        ),
        endsAt,
        onUndo: () => void undo(undoKey),
      });
      onCovered({ request, volunteerId: pick?.volunteerId });
      clearDrafts();
      onCloseSwapRequest();
    },
    // A request someone else resolved (409/404): show what happened.
    onError: (error) => {
      if (isStaleRequest(error) && !isHardConstraint(error))
        onStale(request.id);
    },
    onSettled: refresh,
  });
  const messageId = `swap-cover-message-${request.id}`;
  const placedId = `swap-cover-placed-${request.id}`;
  return (
    <div className="space-y-4">
      <p>
        {replacement
          ? m.swap_board_cover_replace({
              name: first,
              replacement,
              role: request.roleName,
              when,
            })
          : m.swap_board_cover_remove({
              name: first,
              role: request.roleName,
              when,
            })}
      </p>
      {request.note ? (
        <p className="line-clamp-2 text-muted-foreground" title={request.note}>
          {m.swap_board_reason({ reason: request.note })}
        </p>
      ) : null}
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
      {replacement ? (
        <div className="space-y-1.5">
          <Label htmlFor={placedId}>
            {m.swap_board_message_label({ name: replacement })}
          </Label>
          <Textarea
            id={placedId}
            rows={2}
            value={placedDraft}
            onChange={(event) => setPlacedDraft(event.target.value)}
          />
        </div>
      ) : null}
      <p className="text-muted-foreground">
        {replacement
          ? m.swap_board_cover_notice_both({ name: first, replacement })
          : m.swap_board_cover_notice_one({ name: first })}
      </p>
      {cover.isError &&
      (isHardConstraint(cover.error) || !isStaleRequest(cover.error)) ? (
        <p role="alert" className="text-destructive text-sm">
          {replacement && isHardConstraint(cover.error)
            ? m.swap_board_cover_refused({ replacement })
            : m.swap_board_cover_error()}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {pick ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPick(undefined);
              setStep('covering');
            }}
          >
            {m.swap_board_cover_pick_other()}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setPick(undefined);
            setStep('request');
          }}
        >
          {m.swap_board_back()}
        </Button>
        <Button
          type="button"
          disabled={cover.isPending}
          onClick={() => cover.mutate()}
        >
          {cover.isPending ? <Spinner /> : null}
          {m.swap_board_cover_confirm()}
        </Button>
      </div>
    </div>
  );
}

/** The balloon's (or phone sheet's) body: the request with Manter, Trocar and the mark, or a step. */
export function SwapRequestFlow({ flow, anchored }: SwapRequestFlowProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const { request, step, setStep } = flow;
  const { canResolve = true } = useSwapRequestBoard();
  const small = useFormControlSize() === 'touch' ? 'text-sm' : 'text-xs';
  if (canResolve && step === 'keep') return <KeepStep flow={flow} />;
  if (canResolve && step === 'confirm') return <ConfirmStep flow={flow} />;
  // The balloon shows its own strip; only the phone sheet reaches this step here.
  if (canResolve && step === 'covering') return <SheetCovering flow={flow} />;
  const first = firstName(request.volunteerName);
  return (
    <div className="space-y-4" data-testid="swap-request-balloon">
      <Facts request={request} />
      {request.note ? (
        <figure className="space-y-1">
          <blockquote className="radius-surface bg-muted px-3 py-2">
            {m.swap_board_reason({ reason: request.note })}
          </blockquote>
          <figcaption className={cn('text-muted-foreground', small)}>
            {m.swap_board_raised({
              when: formatInstantOf({ value: request.raisedAt, timeZone }),
            })}
          </figcaption>
        </figure>
      ) : null}
      {request.earlierKeptAt ? (
        <p
          className={cn(
            'flex items-start gap-1.5 text-muted-foreground',
            small,
          )}
        >
          <Info
            className="swap-request-info-icon size-3.5 shrink-0"
            aria-hidden
          />
          {m.swap_board_earlier_kept({
            date: formatInstantOf({ value: request.earlierKeptAt, timeZone }),
          })}
        </p>
      ) : null}
      {canResolve ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              data-swap-step="keep"
              onClick={() => setStep('keep')}
            >
              <UserRoundCheck />
              {m.swap_board_keep_action({ name: first })}
            </Button>
            {anchored ? (
              <Button
                type="button"
                data-swap-step="covering"
                onClick={() => setStep('covering')}
              >
                <ArrowLeftRight />
                {m.swap_board_cover_action({ name: first })}
              </Button>
            ) : null}
          </div>
          <LookingMark request={request} />
        </>
      ) : null}
    </div>
  );
}
