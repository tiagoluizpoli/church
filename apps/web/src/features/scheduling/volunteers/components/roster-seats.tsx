import { m } from '@church/i18n/messages';
import type { RosterSeatsProps } from './roster-seats.types';
import { DeletedAccountName } from '@/components/deleted-account-name';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * Who serves in one Role, as seats: each person a filled seat (yours tinted),
 * the open places one dashed seat. Shared by the shift screen and the full schedule.
 */
export function RosterSeats({ people, openCount }: RosterSeatsProps) {
  return (
    // Wraps between seats, never inside one.
    <span className="flex flex-wrap items-center gap-1.5">
      {people.map((person, index) => (
        // Names can repeat within a role; order is stable per read.
        <span
          key={index}
          className={cn(
            'radius-control inline-flex items-center whitespace-nowrap px-2 leading-6',
            person.isYou
              ? 'bg-primary/10 pr-0.5 ring-1 ring-primary/30'
              : 'bg-muted',
          )}
        >
          {/* The name alone in its element, so it reads (and matches) as itself. */}
          {person.name === null ? (
            <DeletedAccountName />
          ) : (
            <span
              className={cn(person.isYou && 'font-semibold')}
              aria-current={person.isYou ? 'true' : undefined}
            >
              {person.name}
            </span>
          )}
          {person.isYou ? (
            <Badge className="ml-1.5">{m.assignment_roster_you()}</Badge>
          ) : null}
          {/* The seats show the separation; a screen reader hears it. */}
          {index < people.length - 1 ? (
            <span className="sr-only">, </span>
          ) : null}
        </span>
      ))}
      {openCount > 0 ? (
        // An empty seat: dashed, so a gap never reads as a name.
        <span className="radius-control inline-flex items-center whitespace-nowrap border border-muted-foreground/45 border-dashed px-1.5 text-muted-foreground text-xs leading-5">
          {people.length > 0 ? <span className="sr-only"> · </span> : null}
          {openCount === 1
            ? m.assignment_roster_open_one()
            : m.assignment_roster_open_other({ count: openCount })}
        </span>
      ) : null}
    </span>
  );
}
