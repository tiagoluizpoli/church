import { m } from '@church/i18n/messages';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type {
  CycleBuilderCellSelectInput,
  MoveAssignmentInput,
} from '../components/builder/board/cycle-builder-cell';
import { builderErrorMessage } from '../utils/builder/cycle-builder-error.utils';
import { isOptimisticAssignmentId } from './use-cycle-builder.optimistic';
import type {
  ApplyAssignmentInput,
  FailedWriteEntry,
  RemoveAssignmentInput,
  ReportInput,
  UnavailableState,
  UseCycleBuilderActionsInput,
  WrapUpMessageInput,
} from './use-cycle-builder-actions.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatTimeOf } from '@/shared/utils/church-time';
import { randomId } from '@/shared/utils/id';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

export type { CycleBuilderMutations } from './use-cycle-builder-actions.types';

/** Long enough to read the person, the Ministry and the hour of each window. */
const WRAP_UP_TOAST_MS = 12_000;

/** One sentence per Wrap-up window the write met; null when it met none. */
function wrapUpMessage({
  answer,
  volunteerName,
  timeZone,
}: WrapUpMessageInput): string | null {
  const sentences = answer.warnings.flatMap((warning) =>
    warning.type === 'WRAP_UP'
      ? [
          m.builder_logic_wrap_up_warning({
            volunteerName,
            ministryName: warning.ministryName,
            time: formatTimeOf({ value: warning.until, timeZone }),
          }),
        ]
      : [],
  );
  return sentences.length > 0 ? sentences.join(' ') : null;
}

export function useCycleBuilderActions({
  data,
  createAssignment,
  deleteAssignment,
  reassignAssignment,
  moveAssignment,
  onAssignmentApplied,
}: UseCycleBuilderActionsInput) {
  const { churchTimezone: timeZone } = useTimezone();
  const [unavailable, setUnavailable] = useState<UnavailableState | null>(null);
  const [failedWrites, setFailedWrites] = useState<FailedWriteEntry[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const isSaving =
    createAssignment.isPending ||
    deleteAssignment.isPending ||
    reassignAssignment.isPending ||
    Boolean(moveAssignment?.isPending);

  const report = ({ message, tone }: ReportInput) => {
    if (tone === 'error') toast.error(message);
    else if (tone === 'warning')
      toast.warning(message, { duration: WRAP_UP_TOAST_MS });
    else toast.success(message);
    setAnnouncement(message);
  };

  const volunteerNameFor = (input: CycleBuilderCellSelectInput): string => {
    if (input.volunteerName) return input.volunteerName;
    const assigned = data.assignments.find(
      (assignment) => assignment.volunteerId === input.volunteerId,
    )?.volunteerName;
    if (assigned) return assigned;
    for (const event of data.events) {
      for (const eventTimeBlock of event.eventTimeBlocks) {
        for (const shift of eventTimeBlock.shifts) {
          const eligible = shift.eligibleVolunteers.find(
            (volunteer) => volunteer.volunteerId === input.volunteerId,
          );
          if (eligible) return eligible.volunteerName;
        }
      }
    }
    return input.volunteerId;
  };

  // Mirrors `volunteerNameFor`'s lookup order — the assignment already on the
  // board first, then the shift's own eligible-volunteer rows — so the
  // confirmation dialog's "Leader" badge reflects the same person
  // `volunteerNameFor` just named (FR-013).
  const volunteerMembershipFor = (
    input: CycleBuilderCellSelectInput,
  ): AssigneeMembership | undefined => {
    const assigned = data.assignments.find(
      (assignment) => assignment.volunteerId === input.volunteerId,
    )?.membership;
    if (assigned) return assigned;
    for (const event of data.events) {
      for (const eventTimeBlock of event.eventTimeBlocks) {
        for (const shift of eventTimeBlock.shifts) {
          const eligible = shift.eligibleVolunteers.find(
            (volunteer) => volunteer.volunteerId === input.volunteerId,
          );
          if (eligible) {
            return {
              ministryAccessLevel: eligible.ministryAccessLevel,
            };
          }
        }
      }
    }
    return undefined;
  };

  const applyAssignment = async ({
    input,
    mode,
  }: ApplyAssignmentInput): Promise<boolean> => {
    const volunteerName = volunteerNameFor(input);
    const eventTimeBlockLabel =
      input.eventTimeBlockLabel ?? m.builder_logic_this_shift();
    const shouldCreate = mode === 'create' || (!mode && !input.assignmentId);
    try {
      let warning: string | null = null;
      if (!shouldCreate && input.assignmentId) {
        const answer = await reassignAssignment.mutateAsync({
          assignmentId: input.assignmentId,
          body: { volunteerId: input.volunteerId },
        });
        warning = wrapUpMessage({ answer, volunteerName, timeZone });
      } else {
        const answer = await createAssignment.mutateAsync({
          shiftId: input.shiftId,
          body: {
            volunteerId: input.volunteerId,
            shiftRequirementId: input.shiftRequirementId,
          },
        });
        warning = wrapUpMessage({ answer, volunteerName, timeZone });
      }
      setFailedWrites((current) =>
        current.filter(
          (record) =>
            record.input.shiftRequirementId !== input.shiftRequirementId ||
            record.input.volunteerId !== input.volunteerId,
        ),
      );
      onAssignmentApplied?.();
      // The Wrap-up warning takes the success toast's place: one toast per write.
      report(
        warning
          ? { message: warning, tone: 'warning' }
          : {
              message: m.builder_logic_assigned({
                volunteerName,
                eventTimeBlockLabel,
              }),
              tone: 'success',
            },
      );
      return true;
    } catch (error) {
      const message = builderErrorMessage({
        error,
        fallback: m.common_assignment_failed(),
      });
      setFailedWrites((current) => [
        ...current,
        {
          failedWrite: {
            failedWriteId: randomId(),
            shiftId: input.shiftId,
            shiftRequirementId: input.shiftRequirementId,
            roleId: input.roleId,
            volunteerId: input.volunteerId,
            volunteerName,
            message,
          },
          input,
        },
      ]);
      report({
        message: m.builder_logic_assign_failed({
          volunteerName,
          eventTimeBlockLabel,
          message,
        }),
        tone: 'error',
      });
      return false;
    }
  };

  const handleSelectAssignment = (input: CycleBuilderCellSelectInput) => {
    if (
      input.assignmentId &&
      isOptimisticAssignmentId({ assignmentId: input.assignmentId })
    )
      return;

    const currentAssignment = input.assignmentId
      ? data.assignments.find(
          (assignment) => assignment.id === input.assignmentId,
        )
      : undefined;
    if (currentAssignment?.volunteerId === input.volunteerId) return;

    if (input.unavailable) {
      setUnavailable({
        input,
        volunteerName: volunteerNameFor(input),
        volunteerMembership: volunteerMembershipFor(input),
      });
      return;
    }
    void applyAssignment({ input });
  };

  const handleMoveRefused = (message: string) =>
    report({ message, tone: 'warning' });

  const handleMove = async (move: MoveAssignmentInput) => {
    const assignment = data.assignments.find(
      (item) => item.id === move.assignmentId,
    );
    // A deleted account's place has no grip to drag (spec #1545).
    if (!assignment?.shiftId || !moveAssignment || !assignment.volunteerId)
      return;
    const input: CycleBuilderCellSelectInput = {
      assignmentId: assignment.id,
      volunteerId: assignment.volunteerId,
      shiftId: assignment.shiftId,
      roleId: assignment.roleId,
      shiftRequirementId: move.shiftRequirementId,
      volunteerName: assignment.volunteerName,
    };
    try {
      const answer = await moveAssignment.mutateAsync({
        assignmentId: move.assignmentId,
        body: { shiftRequirementId: move.shiftRequirementId },
      });
      setFailedWrites((current) =>
        current.filter(
          (record) => record.move?.assignmentId !== move.assignmentId,
        ),
      );
      onAssignmentApplied?.();
      const volunteerName = volunteerNameFor(input);
      const warning = wrapUpMessage({ answer, volunteerName, timeZone });
      report(
        warning
          ? { message: warning, tone: 'warning' }
          : {
              message: m.builder_ui_moved({ name: volunteerName }),
              tone: 'success',
            },
      );
    } catch (error) {
      const message = builderErrorMessage({
        error,
        fallback: m.common_assignment_failed(),
      });
      setFailedWrites((current) => [
        ...current,
        {
          input,
          move,
          failedWrite: {
            failedWriteId: randomId(),
            shiftId: input.shiftId,
            shiftRequirementId: input.shiftRequirementId,
            roleId: input.roleId,
            volunteerId: input.volunteerId,
            volunteerName: volunteerNameFor(input),
            message,
          },
        },
      ]);
      report({ message, tone: 'error' });
    }
  };

  const retryFailedWrite = (failedWriteId: string) => {
    const record = failedWrites.find(
      (item) => item.failedWrite.failedWriteId === failedWriteId,
    );
    if (!record) return;
    setFailedWrites((current) =>
      current.filter(
        (item) => item.failedWrite.failedWriteId !== failedWriteId,
      ),
    );
    if (record.move) void handleMove(record.move);
    else void applyAssignment({ input: record.input });
  };

  const dismissFailedWrite = (failedWriteId: string) => {
    setFailedWrites((current) =>
      current.filter(
        (item) => item.failedWrite.failedWriteId !== failedWriteId,
      ),
    );
  };

  const boardFailedWrites = useMemo(
    () => failedWrites.map((record) => record.failedWrite),
    [failedWrites],
  );

  const confirmUnavailable = () => {
    const confirmed = unavailable;
    setUnavailable(null);
    if (confirmed) void applyAssignment({ input: confirmed.input });
  };

  const removeAssignment = async ({
    assignmentId,
    volunteerName,
  }: RemoveAssignmentInput) => {
    try {
      await deleteAssignment.mutateAsync(assignmentId);
      const message = m.builder_logic_removed({ volunteerName });
      report({
        message,
        tone: 'success',
      });
      return true;
    } catch (error) {
      const fallback = m.common_removal_failed();
      const refusalMessage = builderErrorMessage({ error, fallback });
      const message = m.builder_logic_remove_failed({
        volunteerName,
        message: refusalMessage,
      });
      report({ message, tone: 'error' });
      return false;
    }
  };

  return {
    announcement,
    boardFailedWrites,
    confirmUnavailable,
    dismissFailedWrite,
    failedWrites,
    handleSelectAssignment,
    handleMove,
    handleMoveRefused,
    isSaving,
    unavailable,
    removeAssignment,
    retryFailedWrite,
    setUnavailable,
  };
}
