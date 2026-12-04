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
  AgoraContent,
  AgoraContentInput,
  AgoraLineProps,
  ShareInput,
} from './agora-line.types';
import { buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { AgoraCheckCard } from '@/features/home/components/agora-check';
import { useAgora } from '@/features/home/hooks/use-agora';
import { cn } from '@/lib/utils';
import { pluralMessage } from '@/shared/utils/plural';

const actionClass = cn(buttonVariants({ size: 'touch' }), 'dash-cta w-full');
/** Whole percent, floored like Cobertura's, so the two never disagree and one short never reads 100%. */
const percent = ({ part, whole }: ShareInput) =>
  whole > 0 ? Math.floor((part * 100) / whole) : 0;

function agoraContent({ agora }: AgoraContentInput): AgoraContent {
  switch (agora.kind) {
    case 'setup':
      return {
        icon: Settings2,
        sentence: m.home_agora_setup(),
        action: (
          <a href="#home-setup" className={actionClass}>
            {m.home_agora_setup_action()}
          </a>
        ),
      };
    case 'coverage-gap':
      return {
        icon: CalendarRange,
        fact: {
          share: percent({ part: agora.filled, whole: agora.needed }),
          unit: m.home_agora_filled_unit(),
          caption: m.home_agora_filled_of({
            filled: agora.filled,
            needed: agora.needed,
          }),
        },
        sentence: pluralMessage({
          count: agora.open,
          one: () =>
            m.home_agora_gap_one({
              ministryName: agora.ministryName,
              cycleName: agora.cycleName,
            }),
          other: () =>
            m.home_agora_gap_other({
              ministryName: agora.ministryName,
              cycleName: agora.cycleName,
              count: agora.open,
            }),
        }),
        action: (
          <Link
            to="/app/schedules/$ministryId/$cycleId"
            params={{ ministryId: agora.ministryId, cycleId: agora.cycleId }}
            className={actionClass}
          >
            {m.home_agora_open_schedule()}
          </Link>
        ),
      };
    case 'unanswered':
      return {
        icon: MessageCircleQuestion,
        fact: {
          share: percent({ part: agora.answered, whole: agora.asked }),
          unit: m.home_agora_answered_unit(),
          caption: m.home_agora_answered_of({
            answered: agora.answered,
            asked: agora.asked,
          }),
        },
        sentence: pluralMessage({
          count: agora.count,
          one: () =>
            m.home_agora_unanswered_one({ cycleName: agora.cycleName }),
          other: () =>
            m.home_agora_unanswered_other({
              cycleName: agora.cycleName,
              count: agora.count,
            }),
        }),
        action: (
          <Link
            to="/app/schedules"
            search={{ stage: 'asking' }}
            className={actionClass}
          >
            {m.home_agora_see_schedules()}
          </Link>
        ),
      };
    case 'people-without-ministry':
      return {
        icon: UserX,
        sentence: pluralMessage({
          count: agora.count,
          one: () => m.home_agora_people_one(),
          other: () => m.home_agora_people_other({ count: agora.count }),
        }),
        action: (
          <Link
            to="/app/people"
            search={{ withoutMinistry: true }}
            className={actionClass}
          >
            {m.home_agora_see_people()}
          </Link>
        ),
      };
  }
}

/**
 * "Agora": one sentence and one action for what needs the caller first,
 * derived from the reads Home's widgets already make (same query keys, so no
 * extra request). A source that failed is left out; its widget shows the error.
 */
export function AgoraLine({ capacities, ...props }: AgoraLineProps) {
  const agora = useAgora({ ...props, capacities });
  if (!agora)
    return (
      <Pending label={m.home_agora()}>
        <Skeleton className="h-11 w-full" />
      </Pending>
    );
  // A serving caller's calm is said once, by the serving block's quiet line or its next assignment.
  if (agora.kind === 'calm' && capacities.serving) return null;
  if (agora.kind === 'calm')
    return (
      <section
        aria-labelledby="home-agora"
        className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1"
      >
        <h2 id="home-agora" className="font-semibold">
          {m.home_agora()}
        </h2>
        <p className="flex items-center gap-2 text-muted-foreground">
          <CircleCheck aria-hidden className="size-4" />
          {m.home_agora_calm()}
        </p>
      </section>
    );
  // An availability request gets the dashboard's full card: what is asked and how long is left.
  if (agora.kind === 'check-pending' || agora.kind === 'check-overdue')
    return (
      <AgoraCheckCard
        check={agora.check}
        overdue={agora.kind === 'check-overdue'}
      />
    );
  const { sentence, action, fact, icon: Icon } = agoraContent({ agora });
  // What needs the leader, in the same spotlight card: the sentence, and in the glass tile the fact behind it and the way in.
  return (
    <section
      aria-labelledby="home-agora"
      className="@container agora-dash surface-panel p-4 md:p-5"
    >
      <div className="grid @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-center gap-5">
        <div className="grid min-w-0 gap-3">
          <h2
            id="home-agora"
            className="flex items-center gap-2.5 font-semibold text-base"
          >
            <span className="dash-chip" data-tone="answer">
              <Icon aria-hidden className="size-4" />
            </span>
            {m.home_agora()}
          </h2>
          <p className="text-balance font-semibold text-xl leading-snug md:text-2xl">
            {sentence}
          </p>
        </div>
        <div className="dash-stub radius-surface flex @3xl:w-64 flex-col items-center gap-3 p-5 text-center">
          {fact ? (
            <span className="grid w-full gap-1.5">
              <span className="flex items-baseline justify-center gap-2">
                <span className="font-semibold text-5xl tabular-nums tracking-tight">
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
