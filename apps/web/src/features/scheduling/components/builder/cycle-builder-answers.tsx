import { m } from '@church/i18n/messages';
import { addCalendarDays, compareCalendarDays, now, today } from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { InfoIcon, UsersIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { AnswersRemindButton } from '@/features/scheduling/components/answers-remind-button';
import { availabilityStatusQuery } from '@/features/scheduling/components/availability-status-query';
import { AvailabilityStatusSection } from '@/features/scheduling/components/availability-status-section';
import type { CycleBuilderAnswersProps } from '@/features/scheduling/components/builder/cycle-builder-answers.types';
import { useAnswersRemind } from '@/features/scheduling/hooks/use-answers-remind';
import { answersProgress } from '@/features/scheduling/utils/answers-progress';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatCalendarDateOnly } from '@/shared/utils/church-time';

/** The deadline turns amber this many days ahead while most haven't answered. */
const DUE_SOON_DAYS = 2;

/**
 * The work bar's Respostas column: "X de Y confirmaram", who is still to
 * answer and the deadline, then Ver respostas (the answers panel in a sheet)
 * and Lembrar while someone hasn't answered. Before availability is asked it
 * is a muted empty meter with a line saying so; an ask that reached no one
 * says so in place of the count.
 */
export function CycleBuilderAnswers({
  cycleId,
  ministryId,
  asked,
  readOnly,
  compact,
}: CycleBuilderAnswersProps) {
  const titleId = useId();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { churchTimezone } = useTimezone();
  const { data, isError, refetch } = useQuery({
    ...availabilityStatusQuery({ cycleId, ministryId }),
    enabled: asked,
  });
  const remind = useAnswersRemind({
    cycleId,
    ministryId,
    remindAvailableAt: data?.remindAvailableAt,
  });
  const size = compact ? 'touch' : 'sm';
  // The ask went out but reached no one: nothing to count, so no meter.
  const nobodyAsked = data?.asked === 0;
  const measured = asked && !nobodyAsked;
  const percent =
    data && !nobodyAsked ? Math.round((data.confirmed / data.asked) * 100) : 0;
  const countText = data
    ? m.answers_confirmed_count({
        confirmed: data.confirmed,
        asked: data.asked,
      })
    : '';
  const churchDay = today({ instant: now(), timeZone: churchTimezone });
  const progress = data
    ? answersProgress({ answers: data, churchDay })
    : undefined;
  const pendingCount = progress?.pending ?? 0;
  const answerBy = progress?.answerBy;
  const overdue = Boolean(progress?.deadlinePassed && pendingCount > 0);
  const dueSoon = Boolean(
    answerBy &&
      compareCalendarDays({
        left: answerBy,
        right: addCalendarDays({ day: churchDay, days: DUE_SOON_DAYS }),
      }) <= 0 &&
      pendingCount > (data?.asked ?? 0) / 2,
  );
  const deadlineDate = answerBy
    ? formatCalendarDateOnly({ value: answerBy })
    : undefined;
  const deadline = !deadlineDate
    ? m.answers_no_deadline()
    : overdue
      ? m.builder_answers_deadline_overdue({ date: deadlineDate })
      : m.builder_answers_deadline({ date: deadlineDate });

  return (
    <section
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-3"
      data-testid="cycle-builder-answers"
    >
      <div className="space-y-1.5">
        <p className="flex items-baseline gap-2 text-sm">
          <span id={titleId} className="font-semibold">
            {m.answers_title()}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {!asked
              ? m.builder_answers_not_asked()
              : nobodyAsked
                ? m.answers_empty()
                : countText}
          </span>
          {data && !nobodyAsked ? (
            <span className="ml-auto font-semibold tabular-nums">
              {percent}%
            </span>
          ) : null}
        </p>
        {measured ? (
          <Progress
            aria-labelledby={titleId}
            aria-valuetext={countText}
            value={percent}
            className="[&_[data-slot=progress-track]]:h-1.5 [&_[data-slot=progress-track]]:rounded-full"
          />
        ) : (
          // Nothing to measure yet: an empty, dashed track.
          <span className="block h-1.5 rounded-full border border-border border-dashed" />
        )}
        {!asked ? (
          <p className="flex gap-1.5 text-muted-foreground text-sm">
            <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {m.builder_answers_not_asked_line()}
          </p>
        ) : isError && !data ? (
          <p
            role="alert"
            className="flex flex-wrap items-center gap-2 text-destructive text-xs"
          >
            {m.answers_error()}
            <Button
              type="button"
              variant="outline"
              size={size}
              onClick={() => void refetch()}
            >
              {m.schedules_retry()}
            </Button>
          </p>
        ) : data && !nobodyAsked ? (
          <p className="flex flex-wrap gap-x-1.5 text-muted-foreground text-xs">
            <span>
              {pendingCount > 0
                ? m.builder_answers_pending({ count: pendingCount })
                : m.builder_answers_all_answered()}
            </span>
            {readOnly ? null : (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={cn(
                    overdue
                      ? 'text-destructive'
                      : dueSoon && 'text-amber-700 dark:text-amber-300',
                  )}
                >
                  {deadline}
                </span>
              </>
            )}
          </p>
        ) : null}
      </div>
      {data && !nobodyAsked ? (
        <div
          className="flex flex-wrap items-center gap-2 max-lg:*:flex-1"
          data-testid="cycle-builder-answers-actions"
        >
          <Button
            type="button"
            variant="outline"
            size={size}
            onClick={() => setSheetOpen(true)}
          >
            <UsersIcon />
            {m.answers_view_roster()}
          </Button>
          {!readOnly && pendingCount > 0 ? (
            <AnswersRemindButton
              remind={remind}
              count={pendingCount}
              size={size}
              short={compact}
            />
          ) : null}
        </div>
      ) : null}
      {!readOnly && remind.errorMessage ? (
        <p role="alert" className="text-destructive text-sm">
          {remind.errorMessage}
        </p>
      ) : null}
      <ResponsiveFormSurface
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={m.answers_title()}
        wide
        data-testid="cycle-builder-answers-sheet"
      >
        <AvailabilityStatusSection
          cycleId={cycleId}
          ministryId={ministryId}
          readOnly={readOnly}
          rosterAlwaysOpen
        />
      </ResponsiveFormSurface>
    </section>
  );
}
