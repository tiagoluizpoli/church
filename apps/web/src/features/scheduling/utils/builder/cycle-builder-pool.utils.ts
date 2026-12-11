import type {
  AvailabilityStatus,
  PoolVolunteer,
} from '../../hooks/use-volunteer-pool';
import { answerStateRank } from './cycle-builder-answer-state.utils';
import { conflictReason } from './cycle-builder-conflict.utils';
import type { AnswerState, PoolInput } from './cycle-builder-pool.utils.types';

/**
 * A volunteer's answer across every Shift they could serve: the shared answer
 * when all agree, `partial` when they are free on some Shifts but not all,
 * and otherwise the most open answer, so a pending reply is not hidden behind
 * an "unavailable".
 */
function overallStatus(answers: Set<AnswerState>): AvailabilityStatus {
  if (answers.size > 1 && answers.has('available')) return 'partial';
  return (
    [...answers].sort(
      (left, right) => answerStateRank(left) - answerStateRank(right),
    )[0] ?? 'no_response'
  );
}

export function pool({ data, shift, timeZone }: PoolInput): PoolVolunteer[] {
  const result = new Map<string, PoolVolunteer>();
  const answersById = new Map<string, Set<AnswerState>>();
  const roleNameById = new Map(data.roles.map((role) => [role.id, role.name]));
  for (const event of data.events)
    for (const eventTimeBlock of event.eventTimeBlocks)
      for (const shift of eventTimeBlock.shifts)
        for (const volunteer of shift.eligibleVolunteers) {
          const answers = answersById.get(volunteer.volunteerId) ?? new Set();
          answers.add(volunteer.answerState);
          answersById.set(volunteer.volunteerId, answers);
          result.set(volunteer.volunteerId, {
            volunteerId: volunteer.volunteerId,
            volunteerName: volunteer.volunteerName,
            status: overallStatus(answers),
            // Ids with no matching role are dropped rather than shown raw: a
            // uuid on the card would read as a skill name.
            qualifiedRoleNames: volunteer.qualifiedRoleIds
              .map((roleId) => roleNameById.get(roleId))
              .filter((name): name is string => name != null)
              .sort((left, right) => left.localeCompare(right)),
            lastServedAt: volunteer.lastServedAt,
          });
        }
  if (shift) {
    for (const volunteer of shift.eligibleVolunteers) {
      const existing = result.get(volunteer.volunteerId);
      if (!existing) continue;
      const { conflict } = volunteer;
      result.set(volunteer.volunteerId, {
        ...existing,
        status: volunteer.answerState,
        conflictReason: conflictReason({ conflict, timeZone }),
      });
    }
  }
  for (const assignment of data.assignments)
    if (!result.has(assignment.volunteerId))
      result.set(assignment.volunteerId, {
        volunteerId: assignment.volunteerId,
        volunteerName: assignment.volunteerName ?? assignment.volunteerId,
        status: 'no_response',
      });
  return [...result.values()];
}
