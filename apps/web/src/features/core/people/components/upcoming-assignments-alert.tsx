import { m } from '@church/i18n/messages';
import './upcoming-assignments-alert.css';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type {
  BlockingEventsAlertProps,
  UpcomingAssignmentsAlertProps,
} from '@/features/core/people/components/upcoming-assignments-alert.types';
import { ModuleTurnOnHint } from '@/shared/components/module-turn-on-hint';
import { UnendedEventsWaysOut } from '@/shared/components/unended-events-ways-out';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';

/** The same refusal while Scheduling is off: the Events and their dates, with no link into Scheduling. */
function BlockingEventsAlert({ assignments, title }: BlockingEventsAlertProps) {
  const { churchTimezone } = useTimezone();
  // Two Assignments in one Shift time are one Event to the reader.
  const lines = new Set(
    assignments.map(({ eventTitle, shiftStart, shiftEnd }) =>
      m.people_blocking_event({
        event: eventTitle,
        time: formatInstantRangeOf({
          start: shiftStart,
          end: shiftEnd,
          timeZone: churchTimezone,
        }),
      }),
    ),
  );
  return (
    <Alert variant="destructive" role="alert">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="space-y-2">
        <ul className="upcoming-assignments space-y-1">
          {[...lines].map((line) => (
            <li key={line} className="break-words">
              {line}
            </li>
          ))}
        </ul>
        {/* What to do next isn't an error. */}
        <div className="space-y-2 text-foreground">
          <UnendedEventsWaysOut />
          <p>{m.people_blocking_events_turn_on()}</p>
          <ModuleTurnOnHint />
        </div>
      </AlertDescription>
    </Alert>
  );
}

/** The 409 blocker list: each upcoming Assignment, in Church time, with a new-tab link to its Assign board. */
export function UpcomingAssignmentsAlert({
  assignments,
  title = m.people_roles_blocked_title(),
  offTitle = m.people_roles_blocked_title_scheduling_off(),
}: UpcomingAssignmentsAlertProps) {
  const { churchTimezone } = useTimezone();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  if (schedulingOff) {
    return <BlockingEventsAlert title={offTitle} assignments={assignments} />;
  }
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
