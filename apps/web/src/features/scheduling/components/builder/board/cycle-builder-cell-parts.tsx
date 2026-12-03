import { m } from '@church/i18n/messages';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import {
  GripVerticalIcon,
  LocateFixed,
  RotateCcwIcon,
  XIcon,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import type { CycleBuilderAssignment } from '../../../hooks/use-cycle-builder';
import { isOptimisticAssignmentId } from '../../../hooks/use-cycle-builder.optimistic';
import type { PickerVolunteer } from '../../../utils/builder/cycle-builder-candidate.types';
import { AssignmentChip } from '../assignment/assignment-chip';
import { AssignmentPicker } from '../assignment/assignment-picker';
import {
  ProtoMarker,
  ProtoMarkerFrame,
  useProtoBoard,
} from '../swap-request/swap-request-board.prototype';
import { useSwapRequestBoard } from '../swap-request/swap-request-context';
import { useBoardDragIdentity } from './board-drag-identity';
import { useRecentlyAdded } from './recently-added-context';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface AssignmentButtonProps {
  assignment: CycleBuilderAssignment;
  shiftId: string;
  shiftLabel: string;
  shiftRequirementId: string;
  roleId: string;
  isUnavailable: boolean;
  isEditable?: boolean;
  onRemove: () => void;
  onSelect: (input: AssignmentButtonSelectInput) => void;
  pickerVolunteers: PickerVolunteer[];
  onFocus: () => void;
  moveTargets?: import('../assignment/assignment-picker').MoveTarget[];
  onMove?: (shiftRequirementId: string) => void;
}

export interface AssignmentButtonSelectInput {
  volunteerId: string;
  volunteerName?: string;
}

export function AssignmentButton({
  assignment,
  shiftId,
  shiftLabel,
  shiftRequirementId,
  roleId,
  isUnavailable,
  isEditable = true,
  onRemove,
  onSelect,
  pickerVolunteers,
  onFocus,
  moveTargets,
  onMove,
}: AssignmentButtonProps) {
  const [open, setOpen] = useState(false);
  // The row only carries a client-invented id while the create is in flight, so
  // this is the sync state, not a domain status.
  const isPending = isOptimisticAssignmentId({ assignmentId: assignment.id });
  const moving = useBoardDragIdentity()?.assignment;
  const {
    openRequestByAssignment,
    onOpenSwapRequest,
    coverAssignmentId,
    onCoverHandled,
  } = useSwapRequestBoard();
  const proto = useProtoBoard();
  const protoCovering = proto?.isCovering(assignment.id) ?? false;
  const openSwapRequestId = proto
    ? undefined
    : openRequestByAssignment.get(assignment.id);
  const coverRequested = coverAssignmentId === assignment.id;
  useEffect(() => {
    if (!coverRequested) return;
    // Wait a tick so the closing sheet's focus restore does not dismiss the picker.
    const timer = setTimeout(() => {
      setOpen(true);
      onFocus();
      onCoverHandled();
    }, 0);
    return () => clearTimeout(timer);
  }, [coverRequested, onFocus, onCoverHandled]);
  const chip = (
    <AssignmentChip
      readOnly={isPending || !isEditable}
      volunteerName={assignment.volunteerName ?? assignment.volunteerId}
      volunteerMembership={assignment.membership}
      conflictStatus={isUnavailable ? 'unavailable' : undefined}
      syncState={isPending ? 'pending' : 'saved'}
    />
  );

  return (
    <ProtoMarkerFrame assignmentId={assignment.id}>
      <AssignmentDropTarget
        assignmentId={assignment.id}
        shiftId={shiftId}
        shiftRequirementId={shiftRequirementId}
        disabled={isPending || !isEditable || Boolean(moving)}
        readOnly={isPending || !isEditable}
      >
        {!isPending && isEditable && moveTargets?.length ? (
          <AssignmentDragGrip
            assignment={assignment}
            shiftId={shiftId}
            shiftRequirementId={shiftRequirementId}
            roleId={roleId}
          />
        ) : null}
        {openSwapRequestId ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={m.swap_board_warning_label({
              name: assignment.volunteerName ?? assignment.volunteerId,
            })}
            data-testid="swap-request-warning"
            onClick={() => onOpenSwapRequest(openSwapRequestId)}
          >
            ⚠
          </Button>
        ) : null}
        <ProtoMarker assignmentId={assignment.id} />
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
        {isPending || !isEditable ? (
          chip
        ) : (
          <AssignmentPicker
            open={open}
            onOpenChange={(nextOpen) => {
              setOpen(nextOpen);
              if (nextOpen) onFocus();
            }}
            trigger={chip}
            volunteers={pickerVolunteers}
            hasAssignment
            onSelect={(volunteerId) =>
              protoCovering
                ? proto?.onCoverPicked(
                    assignment.id,
                    pickerVolunteers.find(({ id }) => id === volunteerId)
                      ?.name ?? volunteerId,
                  )
                : onSelect({ volunteerId })
            }
            onRemove={
              protoCovering
                ? () => proto?.onCoverPicked(assignment.id, null)
                : onRemove
            }
            moveTargets={protoCovering ? undefined : moveTargets}
            onMove={onMove}
          />
        )}
      </AssignmentDropTarget>
    </ProtoMarkerFrame>
  );
}

interface AssignmentDragGripProps {
  assignment: CycleBuilderAssignment;
  shiftId: string;
  shiftRequirementId: string;
  roleId: string;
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
        name: assignment.volunteerName ?? assignment.volunteerId,
      })}
      className="cursor-grab touch-none rounded px-1 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <GripVerticalIcon className="size-4" />
    </button>
  );
}

interface AssignmentDropTargetProps {
  assignmentId: string;
  shiftId: string;
  shiftRequirementId: string;
  disabled: boolean;
  readOnly: boolean;
  children: ReactNode;
}

function AssignmentDropTarget({
  assignmentId,
  shiftId,
  shiftRequirementId,
  disabled,
  readOnly,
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
      )}
      data-recent={recent || undefined}
      data-drop-target={readOnly ? undefined : 'replace'}
      data-testid={`cycle-assignment-${assignmentId}`}
    >
      {children}
    </span>
  );
}

export interface FailedAssignmentWrite {
  failedWriteId: string;
  shiftId: string;
  shiftRequirementId: string;
  roleId: string;
  volunteerId: string;
  volunteerName: string;
  message: string;
}

interface FailedAssignmentChipProps {
  failedWrite: FailedAssignmentWrite;
  isEditable?: boolean;
  onRetry: () => void;
  onDismiss: () => void;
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

interface RoleFocusButtonProps {
  roleLabel: string;
  shiftRequirementId: string;
  isFocused: boolean;
  onToggleFocus: () => void;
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
}: RoleFocusButtonProps) {
  const isTouch = useFormControlSize() === 'touch';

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
      onClick={onToggleFocus}
      className={cn(
        '-my-1 -ml-1 h-auto min-w-0 gap-1.5 rounded-md px-1 py-1 font-medium text-foreground text-xs aria-pressed:text-primary',
        isTouch && 'gap-2 py-2 text-sm',
      )}
    >
      <span className="truncate">{roleLabel}</span>
      <LocateFixed className="size-3 shrink-0 text-muted-foreground" />
    </Button>
  );
}
