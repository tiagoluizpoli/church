import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { CalendarRange, MessageCircleQuestion } from 'lucide-react';
import type {
  FocusPrioritySpotlightProps,
  ShareInput,
} from '@/features/scheduling/utils/home-priority.types';
import {
  PrioritySpotlight,
  priorityActionClass,
} from '@/shared/components/priority-spotlight';
import type { PriorityContent } from '@/shared/components/priority-spotlight.types';
import { pluralMessage } from '@/shared/utils/plural';

/** Whole percent, floored like Cobertura's, so the two never disagree and one short never reads 100%. */
const percent = ({ part, whole }: ShareInput) =>
  whole > 0 ? Math.floor((part * 100) / whole) : 0;

function focusContent({
  priority,
}: FocusPrioritySpotlightProps): PriorityContent {
  switch (priority.kind) {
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

/** The focus Cycle's need (its biggest gap or its unanswered requests) in the spotlight card. */
export function FocusPrioritySpotlight({
  priority,
}: FocusPrioritySpotlightProps) {
  return <PrioritySpotlight content={focusContent({ priority })} />;
}
