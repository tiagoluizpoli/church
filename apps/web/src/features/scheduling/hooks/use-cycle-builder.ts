import { m } from '@church/i18n/messages';
import { now } from '@lunalabs/time';
import {
  replaceEqualDeep,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { builderErrorMessage } from '../utils/builder/cycle-builder-error.utils';
import { countCoveredPlaces } from '../utils/builder/cycle-builder-staffing.utils';
import { isActiveAssignment } from '../utils/scheduling-rules';
import { isStaffedEventTimeBlock } from '../utils/shift-verdict';
import {
  addOptimisticAssignment,
  type CycleBuilderQueryData,
  createOptimisticAssignmentId,
  removeOptimisticAssignment,
  replaceOptimisticAssignmentVolunteer,
} from './use-cycle-builder.optimistic';
import type {
  ApplyOptimisticInput,
  AssignedCountEventTimeBlock,
  AssignmentDetailsOfInput,
  CreateCycleAssignmentParams,
  CycleBuilderAssignmentDetails,
  CycleBuilderData,
  CycleBuilderOptimisticContext,
  MoveCycleAssignmentParams,
  PeopleNeededEventTimeBlock,
  ReassignCycleAssignmentParams,
  RollbackOptimisticInput,
  UseCycleBuilderParams,
} from '@/features/scheduling/hooks/use-cycle-builder.types';
import { adminApi } from '@/utils/api-instances';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

// The board's read model, where its readers have always imported it from.
export type {
  CycleBuilderAssignment,
  CycleBuilderData,
  CycleBuilderEligibleVolunteerSummary,
  CycleBuilderEventSummary,
  CycleBuilderEventTimeBlockSummary,
  CycleBuilderRequirementSummary,
  CycleBuilderRoleOption,
  CycleBuilderShiftSummary,
} from '@/features/scheduling/hooks/use-cycle-builder.types';

export const CYCLE_BUILDER_QUERY_KEY = ['cycle-builder'] as const;

function sumPeopleNeeded(
  eventTimeBlocks: PeopleNeededEventTimeBlock[],
): number {
  return eventTimeBlocks.reduce((total, eventTimeBlock) => {
    if (!isStaffedEventTimeBlock(eventTimeBlock)) return total;
    return (
      total +
      eventTimeBlock.shifts.reduce(
        (eventTimeBlockTotal, shift) =>
          eventTimeBlockTotal +
          shift.requirements.reduce(
            (shiftTotal, requirement) => shiftTotal + requirement.peopleNeeded,
            0,
          ),
        0,
      )
    );
  }, 0);
}

function sumAssignedCount(
  eventTimeBlocks: AssignedCountEventTimeBlock[],
): number {
  return eventTimeBlocks.reduce((total, eventTimeBlock) => {
    if (!isStaffedEventTimeBlock(eventTimeBlock)) return total;
    return (
      total +
      eventTimeBlock.shifts.reduce(
        (eventTimeBlockTotal, shift) =>
          eventTimeBlockTotal +
          shift.assignments.filter(isActiveAssignment).length,
        0,
      )
    );
  }, 0);
}

/** A place a deleted account holds (spec #1545) has no name or membership. */
function detailsOf({
  volunteerId,
  volunteerNames,
  volunteerMemberships,
}: AssignmentDetailsOfInput): CycleBuilderAssignmentDetails {
  if (volunteerId === null) return {};
  return {
    volunteerName: volunteerNames.get(volunteerId),
    membership: volunteerMemberships.get(volunteerId),
  };
}

function mapCycleBuilderData(
  data: Awaited<ReturnType<typeof adminApi.getCycleBuilderData>>,
): CycleBuilderData {
  // The payload sends each Volunteer once; every Shift's row carries only what depends on that Shift.
  const volunteersById = new Map(
    data.volunteers.map((volunteer) => [volunteer.volunteerId, volunteer]),
  );
  const volunteerNames = new Map<string, string>();
  const volunteerMemberships = new Map<string, AssigneeMembership>();
  for (const volunteer of data.volunteers) {
    volunteerNames.set(volunteer.volunteerId, volunteer.volunteerName);
    volunteerMemberships.set(volunteer.volunteerId, {
      ministryAccessLevel: volunteer.ministryAccessLevel,
    });
  }

  const assignments = data.events.flatMap((item) =>
    item.eventTimeBlocks.flatMap((eventTimeBlockItem) =>
      eventTimeBlockItem.shifts.flatMap((shiftItem) =>
        shiftItem.assignments.map((assignment) => ({
          ...assignment,
          ...detailsOf({
            volunteerId: assignment.volunteerId,
            volunteerNames,
            volunteerMemberships,
          }),
        })),
      ),
    ),
  );
  const events = data.events.map((item) => {
    const eventTimeBlocks = item.eventTimeBlocks.map((eventTimeBlockItem) => {
      const { cancelled } = eventTimeBlockItem;
      const shifts = eventTimeBlockItem.shifts.map((shiftItem) => {
        const peopleNeeded = shiftItem.requirements.reduce(
          (total, requirement) => total + requirement.peopleNeeded,
          0,
        );
        const assignedCount =
          shiftItem.assignments.filter(isActiveAssignment).length;
        const eligibleVolunteers = shiftItem.eligibleVolunteers.flatMap(
          (eligible) => {
            const volunteer = volunteersById.get(eligible.volunteerId);
            return volunteer ? [{ ...volunteer, ...eligible }] : [];
          },
        );

        return {
          shiftId: shiftItem.shift.id,
          eventTimeBlockId: eventTimeBlockItem.eventTimeBlock.id,
          label: shiftItem.shift.label,
          startTime: shiftItem.shift.startTime,
          endTime: shiftItem.shift.endTime,
          cancelled,
          peopleNeeded,
          assignedCount,
          requirements: shiftItem.requirements,
          assignments: shiftItem.assignments.map((assignment) => ({
            ...assignment,
            ...detailsOf({
              volunteerId: assignment.volunteerId,
              volunteerNames,
              volunteerMemberships,
            }),
          })),
          eligibleVolunteerCount: eligibleVolunteers.length,
          eligibleVolunteers,
        };
      });

      const peopleNeeded = shifts.reduce(
        (total, shift) => total + shift.peopleNeeded,
        0,
      );
      const assignedCount = shifts.reduce(
        (total, shift) => total + shift.assignedCount,
        0,
      );

      return {
        eventTimeBlockId: eventTimeBlockItem.eventTimeBlock.id,
        label: eventTimeBlockItem.eventTimeBlock.label,
        startTime: eventTimeBlockItem.eventTimeBlock.startTime,
        endTime: eventTimeBlockItem.eventTimeBlock.endTime,
        included: eventTimeBlockItem.included,
        cancelled,
        peopleNeeded,
        assignedCount,
        shiftCount: shifts.length,
        shifts,
      };
    });

    const peopleNeeded = sumPeopleNeeded(eventTimeBlocks);
    const assignedCount = sumAssignedCount(eventTimeBlocks);
    const coveredPlaces = eventTimeBlocks
      .filter(isStaffedEventTimeBlock)
      .reduce(
        (covered, block) =>
          covered +
          block.shifts.reduce(
            (total, shift) => total + countCoveredPlaces(shift),
            0,
          ),
        0,
      );

    return {
      participationId: item.participation.id,
      state: item.participation.state,
      eventId: item.event.id,
      title: item.event.title,
      start: item.event.start,
      end: item.event.end,
      status: item.event.status,
      fillRatio: peopleNeeded === 0 ? 0 : coveredPlaces / peopleNeeded,
      peopleNeeded,
      assignedCount,
      eventTimeBlockCount: eventTimeBlocks.filter(isStaffedEventTimeBlock)
        .length,
      eventTimeBlocks,
    };
  });

  return {
    events,
    assignments,
    roles: data.roles,
    affectedVolunteerCount: data.affectedVolunteerCount,
  };
}

export function useCycleBuilder({
  cycleId,
  ministryId,
}: UseCycleBuilderParams) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...CYCLE_BUILDER_QUERY_KEY, cycleId, ministryId],
    queryFn: () => adminApi.getCycleBuilderData(cycleId, { ministryId }),
    meta: { showsOwnError: true },
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });

  const refreshSentState = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: [...CYCLE_BUILDER_QUERY_KEY, cycleId, ministryId],
      }),
      queryClient.invalidateQueries({ queryKey: ['prepare-schedules'] }),
      queryClient.invalidateQueries({
        queryKey: ['prepare-cycle-participation', ministryId, cycleId],
      }),
    ]);
  const sendUpdates = useMutation({
    mutationFn: () => adminApi.sendScheduleUpdates(cycleId, { ministryId }),
    onSuccess: async () => {
      await refreshSentState();
      toast.success(m.schedule_updates_sent());
    },
    // Another tab may have sent them already: refresh so the button goes.
    onError: (error) => {
      void refreshSentState();
      toast.error(
        builderErrorMessage({ error, fallback: m.schedule_updates_failed() }),
      );
    },
  });

  const queryKey = [...CYCLE_BUILDER_QUERY_KEY, cycleId, ministryId];

  // Fire-and-forget on purpose: the cache already holds the optimistic result,
  // so awaiting the refetch would only keep `mutateAsync` — and the toast that
  // follows it — pending for a second round trip.
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ['prepare-schedules'] });
    // A cover closes the Assignment's request: the ⚠ and sheet read from this list.
    void queryClient.invalidateQueries({
      queryKey: ['ministry-swap-requests'],
    });
  };

  const applyOptimistic = async ({
    update,
  }: ApplyOptimisticInput): Promise<CycleBuilderOptimisticContext> => {
    // An in-flight refetch would land after this write and undo it.
    await queryClient.cancelQueries({ queryKey });
    const previous = queryClient.getQueryData<CycleBuilderQueryData>(queryKey);
    if (previous) {
      queryClient.setQueryData<CycleBuilderQueryData>(
        queryKey,
        update({ data: previous }),
      );
    }
    return { previous };
  };

  const rollbackOptimistic = ({ context }: RollbackOptimisticInput): void => {
    if (!context?.previous) return;
    queryClient.setQueryData<CycleBuilderQueryData>(queryKey, context.previous);
  };

  const createAssignment = useMutation({
    mutationFn: ({ shiftId, body }: CreateCycleAssignmentParams) =>
      adminApi.createParticipationAssignment(shiftId, body),
    onMutate: ({ shiftId, body }) =>
      applyOptimistic({
        update: ({ data }) =>
          addOptimisticAssignment({
            data,
            assignmentId: createOptimisticAssignmentId(),
            shiftId,
            body,
            assignedAt: now(),
          }),
      }),
    onError: (_error, _variables, context) => rollbackOptimistic({ context }),
    onSettled: invalidate,
  });

  const deleteAssignment = useMutation({
    mutationFn: (assignmentId: string) =>
      adminApi.deleteParticipationAssignment(assignmentId),
    onMutate: (assignmentId) =>
      applyOptimistic({
        update: ({ data }) =>
          removeOptimisticAssignment({ data, assignmentId }),
      }),
    onError: (_error, _variables, context) => rollbackOptimistic({ context }),
    onSettled: invalidate,
  });

  const reassignAssignment = useMutation({
    mutationFn: ({ assignmentId, body }: ReassignCycleAssignmentParams) =>
      adminApi.reassignParticipationAssignment(assignmentId, body),
    onMutate: ({ assignmentId, body }) =>
      applyOptimistic({
        update: ({ data }) =>
          replaceOptimisticAssignmentVolunteer({
            data,
            assignmentId,
            volunteerId: body.volunteerId,
          }),
      }),
    onError: (_error, _variables, context) => rollbackOptimistic({ context }),
    onSettled: invalidate,
  });

  const moveAssignment = useMutation({
    mutationFn: ({ assignmentId, body }: MoveCycleAssignmentParams) =>
      adminApi.moveParticipationAssignment(assignmentId, body),
    onSettled: invalidate,
  });

  // Each read and optimistic write is mapped afresh; sharing what did not
  // change keeps its identity, so the board re-renders only the changed cells.
  const shared = useRef<CycleBuilderData | undefined>(undefined);
  const data = useMemo(() => {
    if (!query.data) return undefined;
    shared.current = replaceEqualDeep(
      shared.current,
      mapCycleBuilderData(query.data),
    );
    return shared.current;
  }, [query.data]);

  return {
    query,
    data,
    sendUpdates,
    createAssignment,
    deleteAssignment,
    reassignAssignment,
    moveAssignment,
  };
}
