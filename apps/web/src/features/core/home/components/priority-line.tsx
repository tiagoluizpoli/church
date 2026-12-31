import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { CircleCheck, Settings2, UserX } from 'lucide-react';
import type {
  ChurchPrioritySpotlightProps,
  PriorityLineProps,
} from './priority-line.types';
import { usePriority } from '@/features/core/home/hooks/use-priority';
import {
  PrioritySpotlight,
  priorityActionClass,
} from '@/shared/components/priority-spotlight';
import type { PriorityContent } from '@/shared/components/priority-spotlight.types';
import { NO_MINISTRY } from '@/shared/people/people-query-keys';
import { pluralMessage } from '@/shared/utils/plural';

function churchContent({
  priority,
}: ChurchPrioritySpotlightProps): PriorityContent {
  switch (priority.kind) {
    case 'setup':
      return {
        icon: Settings2,
        sentence: m.home_priority_setup(),
        action: (
          <a href="#home-setup" className={priorityActionClass}>
            {m.home_priority_setup_action()}
          </a>
        ),
      };
    case 'people-without-ministry':
      return {
        icon: UserX,
        sentence: pluralMessage({
          count: priority.count,
          one: () => m.home_priority_people_one(),
          other: () => m.home_priority_people_other({ count: priority.count }),
        }),
        action: (
          <Link
            to="/app/people"
            search={{ ministryId: NO_MINISTRY }}
            className={priorityActionClass}
          >
            {m.home_priority_see_people()}
          </Link>
        ),
      };
  }
}

/** Core's own priority (unfinished setup, people without a Ministry) in the spotlight card. */
export function ChurchPrioritySpotlight({
  priority,
}: ChurchPrioritySpotlightProps) {
  return <PrioritySpotlight content={churchContent({ priority })} />;
}

/**
 * "Priority": one sentence and one action for what needs the caller first,
 * the lowest-ranked candidate of every Module's sources. Each section shows
 * only its own: the serving cards hold the caller's availability request, the
 * leadership block the leader's; this line renders the church's and, at the
 * page top, the calm. A source that failed is left out; its widget shows the
 * error.
 */
export function PriorityLine({
  capacities,
  section,
  ...props
}: PriorityLineProps) {
  const priority = usePriority({ ...props, capacities });
  // Sections load their own skeletons; the line appears once every source answered.
  if (priority === undefined) return null;
  if (!section) {
    // A serving caller's calm is said by the serving cards' own empty states.
    if (priority || capacities.serving) return null;
    return (
      <section
        aria-labelledby="home-priority"
        className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1"
      >
        <h2 id="home-priority" className="font-semibold">
          {m.home_priority()}
        </h2>
        <p className="flex items-center gap-2 text-muted-foreground">
          <CircleCheck aria-hidden className="size-4" />
          {m.home_priority_calm()}
        </p>
      </section>
    );
  }
  return priority?.role === section ? priority.display : null;
}
