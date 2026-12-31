import { answerStatus } from '@church/domain-rules/answer-status';
import type {
  AvailabilityStatus,
  PoolVolunteer,
} from '../../hooks/use-volunteer-pool';
import { conflictReason } from './cycle-builder-conflict.utils';
import type {
  AnswerState,
  PoolInput,
  RoleNamesOfInput,
} from './cycle-builder-pool.utils.types';

/**
 * A volunteer's answer across every Shift they could serve, by the server's
 * answer status rule: unanswered while their check is not confirmed, not asked
 * without one, else available, partial or unavailable by their Shifts.
 */
function overallStatus(answers: AnswerState[]): AvailabilityStatus {
  const confirmed = !answers.includes('unanswered');
  const answered = answers.filter((answer) => answer !== 'not_asked');
  if (confirmed && answered.length === 0) return 'not_asked';
  const unavailable = answered.filter((answer) => answer === 'unavailable');
  const status = answerStatus({
    confirmed,
    unavailableShiftCount: unavailable.length,
    shiftCount: answered.length,
  });
  return status === 'pending' ? 'unanswered' : status;
}

function roleNamesOf({ roles, roleIds }: RoleNamesOfInput): string[] {
  const qualified = new Set(roleIds);
  return roles.filter(({ id }) => qualified.has(id)).map(({ name }) => name);
}

export function pool({ data, shift, timeZone }: PoolInput): PoolVolunteer[] {
  const result = new Map<string, PoolVolunteer>();
  const answersById = new Map<string, AnswerState[]>();
  for (const event of data.events)
    for (const eventTimeBlock of event.eventTimeBlocks)
      for (const shift of eventTimeBlock.shifts)
        for (const volunteer of shift.eligibleVolunteers) {
          const answers = answersById.get(volunteer.volunteerId) ?? [];
          answers.push(volunteer.answerState);
          answersById.set(volunteer.volunteerId, answers);
          result.set(volunteer.volunteerId, {
            volunteerId: volunteer.volunteerId,
            volunteerName: volunteer.volunteerName,
            photoUrl: volunteer.photoUrl,
            status: overallStatus(answers),
            // In the Cycle's Role order (the server's, by name). Ids with no
            // matching role are dropped rather than shown raw: a uuid on the
            // card would read as a skill name.
            qualifiedRoleNames: roleNamesOf({
              roles: data.roles,
              roleIds: volunteer.qualifiedRoleIds,
            }),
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
  // A deleted account's place (spec #1545) adds nobody to the pool.
  for (const { volunteerId, volunteerName } of data.assignments)
    if (volunteerId && !result.has(volunteerId))
      result.set(volunteerId, {
        volunteerId,
        volunteerName: volunteerName ?? volunteerId,
        status: 'no_response',
      });
  return [...result.values()];
}
