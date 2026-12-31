import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant } from '@lunalabs/time';
import type {
  AssignmentInput,
  AssignmentInZoneInput,
  AssignmentRoleLineInput,
} from './assignment-link.types';
import { CancelledBadge } from '@/components/cancelled-badge';
import { Badge } from '@/components/ui/badge';
import { formatTimeOf } from '@/shared/utils/church-time';

/** `10:30–12:00` in the Church Timezone. */
export function assignmentTimeRange({
  assignment,
  timeZone,
}: AssignmentInZoneInput): string {
  return `${formatTimeOf({ value: assignment.startTime, timeZone })}–${formatTimeOf({ value: assignment.endTime, timeZone })}`;
}

/** `Role · Sector`, plus the Ministry only when it tells the Volunteer something new. */
export function assignmentRoleLine({
  assignment: a,
  showMinistry,
}: AssignmentRoleLineInput): string {
  const ministry =
    showMinistry && a.ministryName !== a.sectorName ? [a.ministryName] : [];
  return [a.roleName, a.sectorName, ...ministry].join('\u00a0· ');
}

/** Amber marks a swap state the Volunteer should know of: their open request, or stepping into one. */
const attentionBadge =
  'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200';

/** Cancelled, in-progress, open Swap request and Replacement tags. */
export function AssignmentBadges({ assignment: a }: AssignmentInput) {
  const current = now();
  const inProgress =
    compareInstants({
      left: parseInstant({ value: a.startTime }),
      right: current,
    }) <= 0 &&
    compareInstants({
      left: current,
      right: parseInstant({ value: a.endTime }),
    }) < 0;
  return (
    <>
      {a.cancelled ? <CancelledBadge /> : null}
      {inProgress && !a.cancelled ? (
        <Badge>{m.my_schedule_in_progress()}</Badge>
      ) : null}
      {a.swapRequested ? (
        <Badge variant="outline" className={attentionBadge}>
          {m.my_schedule_swap_requested()}
        </Badge>
      ) : null}
      {a.replacing ? (
        <Badge variant="outline" className={attentionBadge}>
          {m.my_schedule_replacing()}
        </Badge>
      ) : null}
    </>
  );
}
