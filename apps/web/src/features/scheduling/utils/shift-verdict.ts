import { compareInstants, parseInstant } from '@lunalabs/time';
import type {
  CountedEventTimeBlock,
  LacksRoleHolderInput,
  ShiftVerdict,
  ShiftVerdictInput,
  VerdictInput,
} from './shift-verdict.types';

export function shiftVerdict({
  shift,
  currentInstant,
  requirement,
}: ShiftVerdictInput): ShiftVerdict {
  const { cancelled, startTime, eligibleVolunteers } = shift;
  if (cancelled) return 'cancelled';
  const start = parseInstant({ value: startTime });
  if (compareInstants({ left: start, right: currentInstant }) <= 0)
    return 'started';
  if (!requirement) return 'actionable';
  const { roleId, hasRoom } = requirement;
  if (!hasRoom) return 'full';
  if (lacksRoleHolder({ eligibleVolunteers, roleId })) return 'no_role_holder';
  return 'actionable';
}

/** Existing Assignments may be moved or removed until the Shift starts. */
export function allowsChanges({ verdict }: VerdictInput): boolean {
  return verdict !== 'cancelled' && verdict !== 'started';
}

/** No role holder still offers the (empty) picker; who may be picked is the
 * candidate's fit. */
export function allowsAdding({ verdict }: VerdictInput): boolean {
  return verdict === 'actionable' || verdict === 'no_role_holder';
}

/** Asked apart from the verdict: the board says so on started and full cells
 * too. */
export function lacksRoleHolder({
  eligibleVolunteers,
  roleId,
}: LacksRoleHolderInput): boolean {
  return !eligibleVolunteers.some((volunteer) =>
    volunteer.qualifiedRoleIds.includes(roleId),
  );
}

/** A time block asks for people only when this Ministry serves it and neither
 * it nor its Event was cancelled. A started one still counts toward coverage. */
export function isStaffedEventTimeBlock({
  included,
  cancelled,
}: CountedEventTimeBlock): boolean {
  return included && !cancelled;
}
