import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { CircleCheck } from 'lucide-react';
import type {
  AgoraContent,
  AgoraContentInput,
  AgoraLineProps,
} from './agora-line.types';
import { buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { AgoraCheckCard } from '@/features/home/components/agora-check';
import { useAgora } from '@/features/home/hooks/use-agora';
import { pluralMessage } from '@/shared/utils/plural';

const actionClass = buttonVariants({ size: 'touch' });

function agoraContent({ agora }: AgoraContentInput): AgoraContent {
  switch (agora.kind) {
    case 'check-overdue':
    case 'check-pending':
      return {
        sentence: (agora.kind === 'check-overdue'
          ? m.home_agora_check_overdue
          : m.home_agora_check_pending)({
          ministryName: agora.check.ministryName,
          cycleName: agora.check.cycleName,
        }),
        action: (
          <Link
            to="/app/availability/$checkId"
            params={{ checkId: agora.check.id }}
            className={actionClass}
          >
            {m.home_agora_answer()}
          </Link>
        ),
      };
    case 'setup':
      return {
        sentence: m.home_agora_setup(),
        action: (
          <a href="#home-setup" className={actionClass}>
            {m.home_agora_setup_action()}
          </a>
        ),
      };
    case 'coverage-gap':
      return {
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
  const { sentence, action } = agoraContent({ agora });
  return (
    <section
      aria-labelledby="home-agora"
      className="radius-surface flex flex-col gap-3 bg-primary/8 p-4 ring-1 ring-primary/15 sm:flex-row sm:items-center sm:gap-4 md:px-5"
    >
      <h2 id="home-agora" className="shrink-0 font-semibold">
        {m.home_agora()}
      </h2>
      <p className="min-w-0 flex-1 text-balance text-lg leading-snug">
        {sentence}
      </p>
      <div className="shrink-0">{action}</div>
    </section>
  );
}
