import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import type { NextShiftTeamProps } from '@/features/scheduling/components/home/my-serving-section.types';
import { fetchAssignmentDetail } from '@/features/scheduling/volunteers/lib/assignment-detail-read';
import { cn } from '@/lib/utils';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

/** Faces shown before the rest fold into "+N". */
const VISIBLE_PEOPLE = 4;

/**
 * Who else serves in the next shift, and the ministry leader to talk to: the
 * shift page's own read, so opening the shift afterwards is instant.
 */
export function NextShiftTeam({
  assignmentId,
  churchId,
  userId,
}: NextShiftTeamProps) {
  const query = useQuery({
    queryKey: ['assignment-detail', assignmentId],
    queryFn: () =>
      fetchAssignmentDetail({ assignmentId, scope: { churchId, userId } }),
  });
  if (!query.data) return null;
  const people = query.data.roster
    .flatMap(({ people: rolePeople }) => rolePeople)
    .filter(({ isYou }) => !isYou)
    .map(({ name }) => name);
  // A teammate who deleted their account (spec #1545) reads as such.
  const deleted = m.person_deleted_account();
  const { leaderName } = query.data;
  if (people.length === 0 && !leaderName) return null;
  const shown = people.slice(0, VISIBLE_PEOPLE);
  const firstNames = shown
    .map((name) => (name === null ? deleted : name.split(' ')[0]))
    .join(', ');
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {people.length > 0 ? (
        <span className="flex items-center gap-2">
          <span aria-hidden className="flex -space-x-1.5">
            {shown.map((name, index) => (
              <span
                // Names can repeat and the roster has no ids; the order is fixed.
                key={`${index}-${name}`}
                className={cn(
                  'radius-control flex size-8 items-center justify-center ring-2 ring-card',
                  name === null
                    ? 'bg-muted'
                    : 'bg-primary/12 font-semibold text-primary text-xs',
                )}
              >
                {name === null
                  ? null
                  : formatVolunteerInitials({ volunteerName: name })}
              </span>
            ))}
            {people.length > VISIBLE_PEOPLE ? (
              <span className="radius-control flex size-8 items-center justify-center bg-muted font-semibold text-muted-foreground text-xs ring-2 ring-card">
                {m.home_team_more({ count: people.length - VISIBLE_PEOPLE })}
              </span>
            ) : null}
          </span>
          <span>
            <span className="text-muted-foreground">
              {m.home_team_title()}:{' '}
            </span>
            {firstNames}
            {people.length > VISIBLE_PEOPLE
              ? ` ${m.home_team_more({ count: people.length - VISIBLE_PEOPLE })}`
              : null}
          </span>
        </span>
      ) : null}
      {leaderName ? (
        <span className="text-muted-foreground">
          {m.home_team_leader({ name: leaderName })}
        </span>
      ) : null}
    </div>
  );
}
