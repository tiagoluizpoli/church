import { m } from '@church/i18n/messages';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import {
  GripVerticalIcon,
  LocateFixed,
  RotateCcwIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import { isOptimisticAssignmentId } from '../../../hooks/use-cycle-builder.optimistic';
import { AssignmentChip } from '../assignment/assignment-chip';
import { AssignmentPicker } from '../assignment/assignment-picker';
import { SwapRequestMarker } from '../swap-request/swap-request-balloon';
import {
  useSwapCover,
  useSwapRequests,
} from '../swap-request/swap-request-context';
import { useBoardDragIdentity } from './board-drag-identity';
import type {
  AssignmentButtonProps,
  AssignmentDragGripProps,
  AssignmentDropTargetProps,
  FailedAssignmentChipProps,
  RoleFocusButtonProps,
  SplitChipProps,
} from './cycle-builder-cell-parts.types';
import { useRecentlyAdded } from './recently-added-context';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function AssignmentButton({
  assignment,
  shift,
  shiftLabel,
  shiftRequirementId,
  roleId,
  isUnavailable,
  isEditable = true,
  onRemove,
  onSelect,
  onFocus,
  moveTargets,
  onMove,
}: AssignmentButtonProps) {
  const [open, setOpen] = useState(false);
  const { shiftId } = shift;
  // The row only carries a client-invented id while the create is in flight, so
  // this is the sync state, not a domain status.
  const isPending = isOptimisticAssignmentId({ assignmentId: assignment.id });
  const moving = useBoardDragIdentity()?.assignment;
  const { coveringAssignmentId, covered } = useSwapCover();
  const covering = coveringAssignmentId === assignment.id;
  const swappedNow =
    covered.get(shiftRequirementId)?.volunteerId === assignment.volunteerId;
  // No Volunteer: the Person deleted their account (spec #1545).
  const volunteerName =
    assignment.volunteerId === null
      ? null
      : (assignment.volunteerName ?? assignment.volunteerId);
  const chip = (
    <AssignmentChip
      readOnly={isPending || !isEditable}
      volunteerName={volunteerName}
      volunteerMembership={assignment.membership}
      conflictStatus={isUnavailable ? 'unavailable' : undefined}
      syncState={isPending ? 'pending' : 'saved'}
    />
  );

  return (
    <AssignmentDropTarget
      assignmentId={assignment.id}
      shiftId={shiftId}
      shiftRequirementId={shiftRequirementId}
      disabled={isPending || !isEditable || Boolean(moving)}
      readOnly={isPending || !isEditable}
      covering={covering}
    >
      {/* A deleted account's place (spec #1545) is reassigned, not dragged. */}
      {!isPending &&
      isEditable &&
      assignment.volunteerId !== null &&
      moveTargets?.length ? (
        <AssignmentDragGrip
          assignment={assignment}
          shiftId={shiftId}
          shiftRequirementId={shiftRequirementId}
          roleId={roleId}
        />
      ) : null}
      {assignment.lateMark ? (
        <Tooltip>
          <TooltipTrigger
            aria-label={m.builder_late_mark_tooltip({ shift: shiftLabel })}
          >
            ⚠
          </TooltipTrigger>
          <TooltipContent>
            {m.builder_late_mark_tooltip({ shift: shiftLabel })}
          </TooltipContent>
        </Tooltip>
      ) : null}
      <SplitChip
        assignmentId={assignment.id}
        volunteerName={volunteerName ?? m.person_deleted_account()}
        isUnavailable={isUnavailable}
      >
        {isPending || !isEditable ? (
          chip
        ) : (
          <AssignmentPicker
            title={volunteerName ?? m.person_deleted_account()}
            open={open}
            onOpenChange={(nextOpen) => {
              setOpen(nextOpen);
              // Covering keeps its one outline on the chip, never the cell's focus tint too.
              if (nextOpen && !covering) onFocus();
            }}
            trigger={chip}
            rankFor={{ shift, roleId, withSuggestions: false }}
            hasAssignment
            onSelect={(volunteerId) => onSelect({ volunteerId })}
            // While covering, only the cover takes the requester off: Só tirar, not a bare removal or move.
            onRemove={covering ? undefined : onRemove}
            moveTargets={covering ? undefined : moveTargets}
            onMove={covering ? undefined : onMove}
          />
        )}
        <SwapRequestMarker assignmentId={assignment.id} />
      </SplitChip>
      {swappedNow ? (
        <span className="self-center px-1 text-muted-foreground text-xs">
          {m.swap_board_swapped_now()}
        </span>
      ) : null}
    </AssignmentDropTarget>
  );
}

/**
 * With an open Swap request, the name and its tag are one chip: one outline around two buttons
 * (the name opens the picker, the tag the request), side by side, or the tag under the name when
 * a narrow lane has no room for both. Without one, the chip draws its own outline. It reads the
 * requests itself, so a change there re-renders only it, never the chip it holds.
 */
function SplitChip({
  assignmentId,
  volunteerName,
  isUnavailable,
  children,
}: SplitChipProps) {
  const joined = useSwapRequests().openRequestByAssignment.has(assignmentId);
  if (!joined) return children;
  return (
    // A fieldset is the group element; min-w-0 lifts its min-content floor so it can wrap.
    <fieldset
      aria-label={volunteerName}
      className={cn(
        'assignment-split-chip radius-control inline-flex min-w-0 max-w-full flex-wrap overflow-hidden border',
        isUnavailable && 'border-destructive/40',
      )}
      data-testid="assignment-split-chip"
    >
      {children}
    </fieldset>
  );
}

function AssignmentDragGrip({
  assignment,
  shiftId,
  shiftRequirementId,
  roleId,
}: AssignmentDragGripProps) {
  const drag = useDraggable({
    id: `move-assignment:${assignment.id}`,
    data: {
      kind: 'assignment',
      assignmentId: assignment.id,
      shiftId,
      shiftRequirementId,
      roleId,
    },
  });
  return (
    <button
      type="button"
      ref={drag.setNodeRef}
      {...drag.listeners}
      {...drag.attributes}
      aria-label={m.builder_ui_drag_assignment({
        name:
          assignment.volunteerId === null
            ? m.person_deleted_account()
            : (assignment.volunteerName ?? assignment.volunteerId),
      })}
      className="cursor-grab touch-none rounded px-1 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <GripVerticalIcon className="size-4" />
    </button>
  );
}

function AssignmentDropTarget({
  assignmentId,
  shiftId,
  shiftRequirementId,
  disabled,
  readOnly,
  covering,
  children,
}: AssignmentDropTargetProps) {
  const target = useDroppable({
    id: `cycle-assignment:${assignmentId}`,
    data: { shiftId, shiftRequirementId, assignmentId },
    disabled,
  });
  const recent = useRecentlyAdded().has(assignmentId);
  return (
    <span
      ref={target.setNodeRef}
      className={cn(
        'inline-flex max-w-full rounded-full transition-shadow duration-1000 ease-out',
        recent && 'ring-2 ring-primary/45 ring-offset-1 ring-offset-background',
        target.isOver && 'ring-1 ring-primary ring-offset-1',
        covering && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
      )}
      data-covering={covering || undefined}
      data-recent={recent || undefined}
      data-drop-target={readOnly ? undefined : 'replace'}
      data-testid={`cycle-assignment-${assignmentId}`}
    >
      {children}
    </span>
  );
}

/** A spot a cover just left open, until it is filled or the cover undone. */
export function OpenSpotChip() {
  return (
    <span
      className="inline-flex h-7 items-center rounded-full border border-muted-foreground border-dashed px-2.5 text-muted-foreground text-xs"
      data-testid="cycle-open-spot"
    >
      {m.swap_board_open_spot()}
    </span>
  );
}

/**
 * A write that did not land, left where the leader watched it appear. Rolling
 * the row out of the board and reporting the failure four seconds later in a
 * corner toast asks her to notice an absence — the one thing a dense grid is
 * worst at showing.
 */
export function FailedAssignmentChip({
  failedWrite,
  isEditable = true,
  onRetry,
  onDismiss,
}: FailedAssignmentChipProps) {
  const isTouch = useFormControlSize() === 'touch';

  return (
    <span
      className="inline-flex max-w-full flex-col gap-0.5"
      data-testid={`cycle-failed-assignment-${failedWrite.failedWriteId}`}
    >
      <span className="inline-flex max-w-full items-center gap-1">
        {/* The toast that reported this is long gone by the time she looks at
            the cell, so the reason has to be reachable from the chip itself. */}
        <Tooltip>
          <TooltipTrigger
            render={
              <AssignmentChip
                volunteerName={failedWrite.volunteerName}
                syncState="failed"
              />
            }
          />
          <TooltipContent>{failedWrite.message}</TooltipContent>
        </Tooltip>
        {isEditable ? (
          <>
            <Button
              type="button"
              size={isTouch ? 'touch' : 'sm'}
              variant="ghost"
              className={cn(
                'h-7 gap-1 px-2 text-xs',
                isTouch && 'h-11 px-3 text-sm',
              )}
              aria-label={m.builder_ui_retry_assign({
                name: failedWrite.volunteerName,
                message: failedWrite.message,
              })}
              onClick={onRetry}
              data-testid="cycle-failed-assignment-retry"
            >
              <RotateCcwIcon className="size-3 shrink-0" />
              {m.builder_ui_retry()}
            </Button>
            <Button
              type="button"
              size={isTouch ? 'icon-touch' : 'icon-sm'}
              variant="ghost"
              aria-label={m.builder_ui_dismiss_failed({
                name: failedWrite.volunteerName,
              })}
              onClick={onDismiss}
              data-testid="cycle-failed-assignment-dismiss"
            >
              <XIcon className="size-3" />
            </Button>
          </>
        ) : null}
      </span>
      {/* Durable text, not just the tooltip above — a leader who looks back at
          this cell three minutes later has no hover in flight to catch it. */}
      <span className="truncate text-destructive text-xs">
        {failedWrite.message}
      </span>
    </span>
  );
}

/**
 * The cell's role label, doubling as the rail's focus control. Focusing is its
 * own affordance because the only way to make the rail rank for a shift×role
 * used to be opening the picker — the one flow a leader working straight from
 * the rail is trying to avoid.
 */
export function RoleFocusButton({
  roleLabel,
  shiftRequirementId,
  isFocused,
  onToggleFocus,
  readOnly = false,
}: RoleFocusButtonProps) {
  const isTouch = useFormControlSize() === 'touch';

  if (readOnly) {
    return (
      <span
        className={cn(
          'min-w-0 truncate font-medium text-foreground text-xs',
          isTouch && 'text-sm',
        )}
        title={roleLabel}
      >
        {roleLabel}
      </span>
    );
  }

  return (
    <Button
      type="button"
      size={isTouch ? 'touch' : 'sm'}
      variant="ghost"
      aria-pressed={isFocused}
      aria-label={
        isFocused
          ? m.builder_ui_focused_role({ role: roleLabel })
          : m.builder_ui_focus_role({ role: roleLabel })
      }
      data-testid={`cycle-requirement-focus-${shiftRequirementId}`}
      title={roleLabel}
      onClick={onToggleFocus}
      className={cn(
        '-my-1 -ml-1 h-auto min-w-0 gap-1.5 rounded-md px-1 py-1 font-medium text-foreground text-xs aria-pressed:text-primary',
        isTouch && 'min-h-11 gap-2 py-2 text-sm',
      )}
    >
      <span className="truncate">{roleLabel}</span>
      <LocateFixed className="size-3 shrink-0 text-muted-foreground" />
    </Button>
  );
}

export type {
  AssignmentButtonSelectInput,
  FailedAssignmentWrite,
} from './cycle-builder-cell-parts.types';
