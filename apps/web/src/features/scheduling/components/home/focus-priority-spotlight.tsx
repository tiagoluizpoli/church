import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  calendarDaysBetween,
  formatLongCalendarDay,
  now,
  today,
} from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  CalendarRange,
  MessageCircleQuestion,
} from 'lucide-react';
import type {
  FocusContentInput,
  FocusPrioritySpotlightProps,
  ShareInput,
  SwapDayInput,
} from '@/features/scheduling/utils/home-priority.types';
import {
  PrioritySpotlight,
  priorityActionClass,
} from '@/shared/components/priority-spotlight';
import type { PriorityContent } from '@/shared/components/priority-spotlight.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { dayOf } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';

/** Whole percent, floored like Cobertura's, so the two never disagree and one short never reads 100%. */
const percent = ({ part, whole }: ShareInput) =>
  whole > 0 ? Math.floor((part * 100) / whole) : 0;

/** "hoje" and "amanhã" for the two nearest days, else the full date. */
function swapDayLabel({ shiftStart, timeZone }: SwapDayInput): string {
  const day = dayOf({ value: shiftStart, timeZone });
  const days = calendarDaysBetween({
    start: today({ instant: now(), timeZone }),
    end: day,
  });
  if (days <= 0) return m.home_priority_swaps_today();
  if (days === 1) return m.home_priority_swaps_tomorrow();
  return formatLongCalendarDay({ day, locale: getLocale() });
}

function focusContent({
  priority,
  timeZone,
}: FocusContentInput): PriorityContent {
  switch (priority.kind) {
    case 'swap-requests': {
      const when = swapDayLabel({
        shiftStart: priority.shiftStart,
        timeZone,
      });
      const { ministryName, count } = priority;
      return {
        icon: ArrowLeftRight,
        sentence: pluralMessage({
          count,
          one: () => m.home_priority_swaps_one({ ministryName, when }),
          other: () =>
            m.home_priority_swaps_other({ ministryName, count, when }),
        }),
        action: (
          <Link
            to="/app/schedules/$ministryId/$cycleId"
            params={{
              ministryId: priority.ministryId,
              cycleId: priority.cycleId,
            }}
            className={priorityActionClass}
          >
            {m.home_priority_open_schedule()}
          </Link>
        ),
      };
    }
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
            className={priorityActionClass}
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
            className={priorityActionClass}
          >
            {m.home_priority_see_schedules()}
          </Link>
        ),
      };
  }
}

/** What the leader's Schedules need (open places, Swap requests or missing answers) in the spotlight card. */
export function FocusPrioritySpotlight({
  priority,
}: FocusPrioritySpotlightProps) {
  const { churchTimezone: timeZone } = useTimezone();
  return <PrioritySpotlight content={focusContent({ priority, timeZone })} />;
}
