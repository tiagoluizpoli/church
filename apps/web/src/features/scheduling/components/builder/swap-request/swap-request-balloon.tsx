import { m } from '@church/i18n/messages';
import { ArrowLeftRight, ChevronRight, Eye, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import './swap-request.css';
import type {
  BalloonContentProps,
  PopoverOpenChangeDetails,
  SwapRequestMarkerProps,
  SwapRequestNextButtonProps,
  SwapRequestSheetFlowProps,
  SwapRequestSheetProps,
  SwapRequestTagForProps,
  SwapRequestTagProps,
  UseStepFocusInput,
} from './swap-request-balloon.types';
import { useSwapRequestBoard, useSwapRequests } from './swap-request-context';
import {
  CoveringStrip,
  SwapRequestFlow,
  swapRequestFlowTitle,
  useStartsIn,
  useSwapRequestFlow,
} from './swap-request-flow';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

/** The house form surface's breakpoint: a balloon above it, a bottom sheet below. */
export const SWAP_BALLOON_QUERY = '(min-width: 768px)';

/**
 * The right half of the person's split chip, inside its outline. Forwards every prop, so the
 * balloon's trigger wiring (aria, ref, focus return) lands on it.
 */
function SwapRequestTag({ request, className, ...props }: SwapRequestTagProps) {
  const soon = useStartsIn(request);
  const { looking } = request;
  // No name: a Person who deleted their account (spec #1545).
  const deleted = m.person_deleted_account();
  const name = request.volunteerName ?? deleted;
  const label = !looking
    ? m.swap_board_tag_label({ name, soon })
    : looking.isMine
      ? m.swap_board_tag_label_mine({ name, soon })
      : m.swap_board_tag_label_other({
          name,
          soon,
          looker: looking.name ?? deleted,
        });
  return (
    <button
      type="button"
      aria-label={label}
      data-testid="swap-request-tag"
      {...props}
      className={cn(
        'swap-request-tag meter-warning-tint inline-flex min-h-6 grow items-center gap-1 whitespace-nowrap px-2 py-0.5 font-medium text-foreground text-xs leading-none focus-visible:outline-2 focus-visible:outline-ring',
        className,
      )}
    >
      <ArrowLeftRight className="size-3" aria-hidden />
      {m.swap_board_tag({ soon })}
      {looking ? (
        <span className="inline-flex items-center gap-0.5 text-muted-foreground">
          <Eye className="size-3" aria-hidden />
          {looking.isMine
            ? m.swap_board_tag_you()
            : (looking.name ?? m.person_deleted_account())}
        </span>
      ) : null}
    </button>
  );
}

/**
 * A new step replaces the content under the focus: back on the request,
 * focus returns to the button that opened the step left; any other step
 * starts at its first control. Covering in the balloon leaves focus to the
 * cell's picker, and the confirm popup after it is a new one base-ui focuses.
 * Covering in the sheet holds focus on the rail's place until the rail's
 * heading moves it to the best candidate: focus lost to the page would make
 * the sheet take it back a frame later.
 */
function useStepFocus({ step, bodyRef, balloon = false }: UseStepFocusInput) {
  const shownStep = useRef(step);
  useEffect(() => {
    const left = shownStep.current;
    if (left === step) return;
    shownStep.current = step;
    const body = bodyRef.current;
    if (!body) return;
    if (step === 'covering') {
      if (!balloon)
        body.querySelector<HTMLElement>('[data-swap-sheet-rail]')?.focus();
      return;
    }
    if (balloon && left === 'covering' && step !== 'request') return;
    const opener =
      step === 'request'
        ? body.querySelector<HTMLElement>(`[data-swap-step="${left}"]`)
        : null;
    (
      opener ??
      body.querySelector<HTMLElement>('textarea, button:not(:disabled)')
    )?.focus();
  }, [step, bodyRef, balloon]);
}

/** The strip stays above its chip, never flipping onto the chip's own picker below it. */
const STRIP_COLLISION = {
  side: 'none',
  align: 'shift',
  fallbackAxisSide: 'none',
} as const;

function BalloonContent({ request, board, chip }: BalloonContentProps) {
  const flow = useSwapRequestFlow(request);
  const bodyRef = useRef<HTMLDivElement>(null);
  useStepFocus({ step: flow.step, bodyRef, balloon: true });
  if (flow.step === 'covering') {
    // A strip on the chip that leaves focus free for the cell's picker: no title, no Close part.
    return (
      <PopoverContent
        // Above the chip: the chip's picker opens below it.
        side="top"
        align="start"
        // The whole chip: on two lines the tag is its lower half, and the strip would cover the name.
        anchor={chip}
        collisionAvoidance={STRIP_COLLISION}
        // Within the board, so it never reaches over the rail's list.
        collisionBoundary={board ?? undefined}
        initialFocus={false}
        aria-label={m.swap_board_cover_strip_label({
          name: request.volunteerName ?? m.person_deleted_account(),
        })}
        className="swap-request-strip w-auto p-2 text-sm"
        data-testid="swap-request-strip"
      >
        <CoveringStrip flow={flow} />
      </PopoverContent>
    );
  }
  return (
    <PopoverContent
      side="bottom"
      align="start"
      className="w-80 gap-3 p-4 text-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <PopoverTitle className="font-semibold text-base">
          {swapRequestFlowTitle(flow)}
        </PopoverTitle>
        {/* A Close part inside is what makes base-ui trap focus in the balloon. */}
        <PopoverClose
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={m.swap_board_close()}
            />
          }
        >
          <X />
        </PopoverClose>
      </div>
      <div ref={bodyRef}>
        <SwapRequestFlow flow={flow} anchored />
      </div>
    </PopoverContent>
  );
}

/** The tag right after the name, in the same chip; above the breakpoint it anchors the request's balloon. */
export function SwapRequestMarker({ assignmentId }: SwapRequestMarkerProps) {
  const request = useSwapRequests().openRequestByAssignment.get(assignmentId);
  // Only a chip with an open request follows the flow: the others stay still as a balloon moves.
  if (!request) return null;
  return <SwapRequestTagFor assignmentId={assignmentId} request={request} />;
}

function SwapRequestTagFor({ assignmentId, request }: SwapRequestTagForProps) {
  const {
    selectedSwapRequestId,
    onOpenSwapRequest,
    onCloseSwapRequest,
    step,
    setStep,
    onAnchor,
  } = useSwapRequestBoard();
  const isDesktop = useMediaQuery(SWAP_BALLOON_QUERY);
  const tagRef = useRef<HTMLButtonElement>(null);
  // A filter can hide the chip: the board then opens the request in the sheet.
  useEffect(() => onAnchor(assignmentId), [assignmentId, onAnchor]);
  const isOpen = selectedSwapRequestId === request.id;
  useEffect(() => {
    // Only as far as needed: never sideways past the cell.
    if (isOpen)
      tagRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [isOpen]);
  const open = () => onOpenSwapRequest(request.id);
  if (!isDesktop) {
    return (
      <SwapRequestTag
        ref={tagRef}
        request={request}
        onClick={open}
        className="min-h-11"
      />
    );
  }
  const covering = isOpen && step === 'covering';
  // named-parameters-ignore: base-ui's onOpenChange signature (open, eventDetails), not ours
  const onOpenChange = (
    next: boolean,
    { reason }: PopoverOpenChangeDetails,
  ) => {
    if (next) return open();
    // While covering, the leader works in the cell's picker; only Esc leaves, back to the request.
    if (!covering) return onCloseSwapRequest();
    if (reason === 'escape-key') setStep('request');
  };
  return (
    <Popover
      open={isOpen}
      modal={covering ? false : 'trap-focus'}
      onOpenChange={onOpenChange}
    >
      <PopoverTrigger
        render={<SwapRequestTag ref={tagRef} request={request} />}
      />
      {isOpen ? (
        <BalloonContent
          key={request.id}
          request={request}
          board={tagRef.current?.closest('.builder-board-flat')}
          chip={tagRef.current?.closest('.assignment-split-chip')}
        />
      ) : null}
    </Popover>
  );
}

function SheetFlow({ request, onBoard }: SwapRequestSheetFlowProps) {
  const { onCloseSwapRequest } = useSwapRequestBoard();
  const flow = useSwapRequestFlow(request);
  const bodyRef = useRef<HTMLDivElement>(null);
  useStepFocus({ step: flow.step, bodyRef });
  return (
    <ResponsiveFormSurface
      open
      onOpenChange={(open) => !open && onCloseSwapRequest()}
      title={swapRequestFlowTitle(flow)}
    >
      <div ref={bodyRef}>
        <SwapRequestFlow flow={flow} anchored={onBoard} />
      </div>
    </ResponsiveFormSurface>
  );
}

/** Below the breakpoint, or when the request's spot is not on the board, the flow runs in the house sheet/dialog. */
export function SwapRequestSheet({ request, onBoard }: SwapRequestSheetProps) {
  const isDesktop = useMediaQuery(SWAP_BALLOON_QUERY);
  if (!request || (isDesktop && onBoard)) return null;
  return <SheetFlow key={request.id} request={request} onBoard={onBoard} />;
}

/** "Pedidos de troca N · Ver próximo": the next open request after the one open, in server order. */
export function SwapRequestNextButton({
  openRequests,
  compact,
}: SwapRequestNextButtonProps) {
  const { selectedSwapRequestId, onOpenSwapRequest } = useSwapRequestBoard();
  // Pressing it dismisses the open balloon first, so remember where we were.
  const lastRef = useRef<string>(undefined);
  if (openRequests.length === 0) return null;
  const current = selectedSwapRequestId ?? lastRef.current;
  const index = openRequests.findIndex(({ id }) => id === current);
  const next = openRequests[(index + 1) % openRequests.length];
  return (
    <Button
      type="button"
      variant="outline"
      size={compact ? 'touch' : 'sm'}
      onClick={() => {
        if (!next) return;
        lastRef.current = next.id;
        onOpenSwapRequest(next.id);
      }}
    >
      <ArrowLeftRight aria-hidden />
      {m.builder_header_swap_requests()}
      <span
        data-testid="cycle-builder-swap-request-count"
        className="meter-warning-tint radius-control px-1.5 font-semibold tabular-nums"
      >
        {openRequests.length}
      </span>
      {m.swap_board_next()}
      <ChevronRight aria-hidden />
    </Button>
  );
}
