import { m } from '@church/i18n/messages';
import './upcoming-assignments-alert.css';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { UpcomingAssignmentsAlertProps } from '@/features/core/people/components/upcoming-assignments-alert.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';

/** The 409 blocker list: each upcoming Assignment, in Church time, with a new-tab link to its Assign board. */
export function UpcomingAssignmentsAlert({
  assignments,
  title = m.people_roles_blocked_title(),
}: UpcomingAssignmentsAlertProps) {
  const { churchTimezone } = useTimezone();
  return (
    <Alert variant="destructive" role="alert">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>{m.error_upcoming_assignments()}</p>
        <ul className="upcoming-assignments space-y-1">
          {assignments.map((blocker) => (
            <li key={blocker.assignmentId} className="break-words">
              {m.people_roles_blocker({
                event: blocker.eventTitle,
                time: formatInstantRangeOf({
                  start: blocker.shiftStart,
                  end: blocker.shiftEnd,
                  timeZone: churchTimezone,
                }),
                sector: blocker.sectorName,
                role: blocker.roleName,
              })}{' '}
              <a
                href={`/app/schedules/${blocker.ministryId}/${blocker.cycleId}/assign`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline underline-offset-4"
              >
                {m.people_roles_blocker_link()}{' '}
                <span className="sr-only">
                  {m.invitations_invite_new_tab()}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
