import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import {
  CalendarRange,
  CircleCheck,
  MessageCircleQuestion,
  Settings2,
  UserX,
} from 'lucide-react';
import type {
  PriorityContent,
  PriorityContentInput,
  PriorityLineProps,
  PrioritySpotlightProps,
  ShareInput,
  SpotlightPriority,
} from './priority-line.types';
import { buttonVariants } from '@/components/ui/button';
import { usePriority } from '@/features/home/hooks/use-priority';
import { priorityRole } from '@/features/home/lib/priority';
import { NO_MINISTRY } from '@/features/people/people-queries';
import { cn } from '@/lib/utils';
import { pluralMessage } from '@/shared/utils/plural';

const actionClass = cn(buttonVariants({ size: 'touch' }), 'dash-cta w-full');
/** Whole percent, floored like Cobertura's, so the two never disagree and one short never reads 100%. */
const percent = ({ part, whole }: ShareInput) =>
  whole > 0 ? Math.floor((part * 100) / whole) : 0;

function priorityContent({ priority }: PriorityContentInput): PriorityContent {
  switch (priority.kind) {
    case 'setup':
      return {
        icon: Settings2,
        sentence: m.home_priority_setup(),
        action: (
          <a href="#home-setup" className={actionClass}>
            {m.home_priority_setup_action()}
          </a>
        ),
      };
    case 'coverage-gap':
      return {
        icon: CalendarRange,
        fact: {
          share: percent({ part: priority.filled, whole: priority.needed }),
          unit: m.home_priority_filled_unit(),
          caption: m.home_priority_filled_of({
            filled: priority.filled,
            needed: priority.needed,
          }),
        },
        sentence: pluralMessage({
          count: priority.open,
          one: () =>
            m.home_priority_gap_one({
              ministryName: priority.ministryName,
              cycleName: priority.cycleName,
            }),
          other: () =>
            m.home_priority_gap_other({
              ministryName: priority.ministryName,
              cycleName: priority.cycleName,
              count: priority.open,
            }),
        }),
        action: (
          <Link
            to="/app/schedules/$ministryId/$cycleId"
            params={{
              ministryId: priority.ministryId,
              cycleId: priority.cycleId,
            }}
            className={actionClass}
          >
            {m.home_priority_open_schedule()}
          </Link>
        ),
      };
    case 'unanswered':
      return {
        icon: MessageCircleQuestion,
        fact: {
          share: percent({ part: priority.answered, whole: priority.asked }),
          unit: m.home_priority_answered_unit(),
          caption: m.home_priority_answered_of({
            answered: priority.answered,
            asked: priority.asked,
          }),
        },
        sentence: pluralMessage({
          count: priority.count,
          one: () =>
            m.home_priority_unanswered_one({ cycleName: priority.cycleName }),
          other: () =>
            m.home_priority_unanswered_other({
              cycleName: priority.cycleName,
              count: priority.count,
            }),
        }),
        action: (
          <Link
            to="/app/schedules"
            search={{ stage: 'asking' }}
            className={actionClass}
          >
            {m.home_priority_see_schedules()}
          </Link>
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
            className={actionClass}
          >
            {m.home_priority_see_people()}
          </Link>
        ),
      };
  }
}

/** The Priority the spotlight card says, or `null`: the caller's own availability request has its own card. */
export const spotlightOf = ({
  priority,
}: SpotlightPriority): PrioritySpotlightProps['priority'] | null =>
  priority.kind === 'calm' ||
  priority.kind === 'check-pending' ||
  priority.kind === 'check-overdue'
    ? null
    : priority;

/**
 * "Priority": one sentence and one action for what needs the caller first,
 * derived from the reads Home's widgets already make (same query keys, so no
 * extra request). Each section shows only its own (`priorityRole`): the serving
 * cards hold the caller's availability request, `SchedulingFocus` the
 * leader's; this line renders the church's and, at the page top, the calm. A
 * source that failed is left out; its widget shows the error.
 */
export function PriorityLine({
  capacities,
  section,
  ...props
}: PriorityLineProps) {
  const priority = usePriority({ ...props, capacities });
  // Sections load their own skeletons; the line appears once every source answered.
  if (!priority) return null;
  if (!section) {
    // A serving caller's calm is said by the serving cards' own empty states.
    if (priority.kind !== 'calm' || capacities.serving) return null;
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
  if (priorityRole(priority) !== section) return null;
  const spotlight = spotlightOf({ priority });
  return spotlight ? <PrioritySpotlight priority={spotlight} /> : null;
}

/** What needs the leader or admin, in the spotlight card: the sentence, and in the glass tile the fact behind it and the way in. */
export function PrioritySpotlight({ priority }: PrioritySpotlightProps) {
  const { sentence, action, fact, icon: Icon } = priorityContent({ priority });
  return (
    <section
      aria-labelledby="home-priority"
      className="@container priority-dash surface-panel h-full p-4 md:p-5"
    >
      <div className="grid h-full @3xl:grid-cols-[minmax(0,1fr)_auto] content-between @3xl:items-center gap-4">
        <div className="grid min-w-0 gap-3">
          <h3
            id="home-priority"
            className="flex items-center gap-2.5 font-semibold text-base"
          >
            <span className="dash-chip" data-tone="answer">
              <Icon aria-hidden className="size-4" />
            </span>
            {m.home_priority()}
          </h3>
          <p className="text-balance font-semibold text-xl leading-snug md:text-2xl">
            {sentence}
          </p>
        </div>
        <div className="dash-stub radius-surface flex @3xl:w-64 flex-col items-center gap-3 p-4 text-center">
          {fact ? (
            <span className="grid w-full gap-1.5">
              <span className="flex items-baseline justify-center gap-2">
                <span className="font-semibold text-4xl tabular-nums tracking-tight">
                  {fact.share}%
                </span>
                <span className="text-muted-foreground">{fact.unit}</span>
              </span>
              <span
                aria-hidden
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${fact.share}%` }}
                />
              </span>
              <span className="text-muted-foreground text-sm">
                {fact.caption}
              </span>
            </span>
          ) : null}
          {action}
        </div>
      </div>
    </section>
  );
}
