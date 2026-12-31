import { isActiveAssignment } from '../scheduling-rules';
import { answerStateRank } from './cycle-builder-answer-state.utils';
import { lastServedMillis } from './cycle-builder-date.utils';
import { shiftRoleFitForEligibleVolunteer } from './cycle-builder-fit.utils';
import type {
  CountWorkloadInput,
  LastServedAtInput,
  RankVolunteersForShiftRoleInput,
  ShiftRoleRanking,
} from './cycle-builder-ranking.utils.types';

/** Active assignments per volunteer across the whole cycle (FR-017). */
export function countWorkload({
  assignments,
}: CountWorkloadInput): Map<string, number> {
  const workload = new Map<string, number>();
  // A deleted account's place (spec #1545) is nobody's workload.
  for (const { status, volunteerId } of assignments)
    if (isActiveAssignment({ status }) && volunteerId)
      workload.set(volunteerId, (workload.get(volunteerId) ?? 0) + 1);
  return workload;
}

const lastServedAt = ({ volunteer }: LastServedAtInput): number =>
  lastServedMillis({ lastServedAt: volunteer.lastServedAt });

/** Rank Role holders for the focused Shift. */
export function rankVolunteersForShiftRole({
  shift,
  roleId,
  assignments,
}: RankVolunteersForShiftRoleInput): ShiftRoleRanking {
  const workload = countWorkload({ assignments });
  const assignedVolunteerIds = new Set(
    shift.assignments
      .filter((assignment) => isActiveAssignment({ status: assignment.status }))
      .flatMap(({ volunteerId }) => (volunteerId ? [volunteerId] : [])),
  );
  // list-order: ranks by the Cycle's workload, counted from the board's optimistic assignments
  const ranked = shift.eligibleVolunteers
    .filter(
      (volunteer) =>
        !assignedVolunteerIds.has(volunteer.volunteerId) &&
        volunteer.qualifiedRoleIds.includes(roleId),
    )
    .sort(
      (left, right) =>
        answerStateRank(left.answerState) -
          answerStateRank(right.answerState) ||
        lastServedAt({ volunteer: left }) -
          lastServedAt({ volunteer: right }) ||
        (workload.get(left.volunteerId) ?? 0) -
          (workload.get(right.volunteerId) ?? 0) ||
        left.volunteerName.localeCompare(right.volunteerName),
    );

  return {
    ids: ranked.map((volunteer) => volunteer.volunteerId),
    idealVolunteerId: ranked.find(
      (volunteer) =>
        volunteer.answerState === 'available' &&
        shiftRoleFitForEligibleVolunteer({ volunteer, roleId }).tier ===
          'ready' &&
        (workload.get(volunteer.volunteerId) ?? 0) === 0,
    )?.volunteerId,
  };
}
