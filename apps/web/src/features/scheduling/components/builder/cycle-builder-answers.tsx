import { m } from '@church/i18n/messages';
import {
  addCalendarDays,
  compareCalendarDays,
  formatDayAndMonth,
  now,
  today,
} from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { InfoIcon, RotateCwIcon, UsersIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { AnswersRemindButton } from '@/features/scheduling/components/answers-remind-button';
import { availabilityStatusQuery } from '@/features/scheduling/components/availability-status-query';
import { AvailabilityStatusSection } from '@/features/scheduling/components/availability-status-section';
import type {
  AnswersViewInput,
  CycleBuilderAnswersActionsProps,
  CycleBuilderAnswersMeterProps,
} from '@/features/scheduling/components/builder/cycle-builder-answers.types';
import {
  MeterLine,
  meterTrackClassName,
} from '@/features/scheduling/components/builder/meter-line';
import { useAnswersRemind } from '@/features/scheduling/hooks/use-answers-remind';
import { answersProgress } from '@/features/scheduling/utils/answers-progress';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The deadline turns amber this many days ahead while most haven't answered. */
const DUE_SOON_DAYS = 2;

/** What both halves read: the counts, who is pending and the deadline's tone. */
function useAnswersView({ cycleId, ministryId, asked }: AnswersViewInput) {
  const { churchTimezone } = useTimezone();
  const query = useQuery({
    ...availabilityStatusQuery({ cycleId, ministryId }),
    enabled: asked,
    // The meter says so itself, with its own retry: no app-wide toast too.
    meta: { showsOwnError: true },
  });
  const { data } = query;
  // The ask went out but reached no one: nothing to count, so no meter.
  const nobodyAsked = data?.asked === 0;
  const percent =
    data && !nobodyAsked ? Math.round((data.confirmed / data.asked) * 100) : 0;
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
  return {
    ...query,
    nobodyAsked,
    percent,
    pendingCount,
    answerBy,
    overdue,
    dueSoon,
  };
}

/**
 * Montar escala's Respostas meter, in the action row above Vagas:
 * "Respostas ━━ 42/58 até 15/12". Before availability is asked the track is
 * dashed and says so, with an info button whose popover explains it; an ask
 * that reached no one says so in place of the count. The sentence
 * ("42 de 58 confirmaram") is the bar's accessible value.
 */
export function CycleBuilderAnswersMeter({
  cycleId,
  ministryId,
  asked,
  readOnly,
}: CycleBuilderAnswersMeterProps) {
  const titleId = useId();
  const view = useAnswersView({ cycleId, ministryId, asked });
  const { data, nobodyAsked, percent, answerBy, overdue, dueSoon } = view;
  const measured = Boolean(asked && data && !nobodyAsked);
  const deadlineDate =
    answerBy && !readOnly ? formatDayAndMonth({ day: answerBy }) : undefined;
  const loadFailed = Boolean(asked && view.isError && !data);
  const note = !asked ? (
    <span className="inline-flex items-center gap-1">
      {m.builder_meter_not_asked()}
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              // A 24px icon, with its hit area grown to a touch target.
              className="relative text-muted-foreground after:absolute after:-inset-2.5"
              aria-label={m.builder_meter_not_asked_info()}
            />
          }
        >
          <InfoIcon aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent className="text-sm leading-relaxed">
          {m.builder_answers_not_asked_line()}
        </PopoverContent>
      </Popover>
    </span>
  ) : loadFailed ? (
    <span className="inline-flex items-center gap-1">
      <span role="alert" className="text-destructive">
        {m.builder_meter_error()}
      </span>
      {/* An icon: the words would overflow the meter's note cell. */}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="relative after:absolute after:-inset-2.5"
        aria-label={m.schedules_retry()}
        title={m.schedules_retry()}
        onClick={() => void view.refetch()}
      >
        <RotateCwIcon aria-hidden="true" />
      </Button>
    </span>
  ) : nobodyAsked ? (
    m.builder_meter_nobody()
  ) : deadlineDate ? (
    overdue ? (
      m.builder_meter_deadline_overdue({ date: deadlineDate })
    ) : (
      m.builder_meter_deadline({ date: deadlineDate })
    )
  ) : undefined;

  return (
    <MeterLine
      testId="cycle-builder-answers"
      titleId={titleId}
      title={m.answers_title()}
      value={
        measured && data
          ? m.builder_meter_ratio({ done: data.confirmed, total: data.asked })
          : ''
      }
      note={note}
      noteTone={overdue ? 'danger' : dueSoon ? 'warning' : undefined}
      track={
        measured && data ? (
          <Progress
            aria-labelledby={titleId}
            aria-valuetext={m.answers_confirmed_count({
              confirmed: data.confirmed,
              asked: data.asked,
            })}
            value={percent}
            trackClassName={meterTrackClassName}
          />
        ) : (
          // Nothing to measure: an empty, dashed track.
          <span className="block h-1 rounded-full border border-border border-dashed" />
        )
      }
    />
  );
}

/**
 * The action row's answers actions: Ver respostas (the answers panel in a
 * sheet) and Lembrar while someone hasn't answered, published or not. Nothing before the ask,
 * or when it reached no one.
 */
export function CycleBuilderAnswersActions({
  cycleId,
  ministryId,
  asked,
  readOnly,
  compact,
  remindable,
}: CycleBuilderAnswersActionsProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const { data, nobodyAsked, pendingCount } = useAnswersView({
    cycleId,
    ministryId,
    asked,
  });
  const remind = useAnswersRemind({
    cycleId,
    ministryId,
    remindAvailableAt: data?.remindAvailableAt,
  });
  if (!data || nobodyAsked) return null;
  const size = compact ? 'touch' : 'sm';
  return (
    <>
      <div className="contents" data-testid="cycle-builder-answers-actions">
        <Button
          type="button"
          variant="outline"
          size={size}
          onClick={() => setSheetOpen(true)}
        >
          <UsersIcon />
          {m.answers_view_roster()}
        </Button>
        {remindable && pendingCount > 0 ? (
          <AnswersRemindButton
            remind={remind}
            count={pendingCount}
            size={size}
            // Short at every width: the full label pushes Publicar onto a second line at 1440.
            short
          />
        ) : null}
      </div>
      {remindable && remind.errorMessage ? (
        <p role="alert" className="w-full text-destructive text-sm">
          {remind.errorMessage}
        </p>
      ) : null}
      <ResponsiveFormSurface
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={m.answers_title()}
        wide
        // Fixed and roomy: the roster's filters and search never resize it.
        fill
        data-testid="cycle-builder-answers-sheet"
      >
        <AvailabilityStatusSection
          cycleId={cycleId}
          ministryId={ministryId}
          readOnly={readOnly}
          remindable={remindable}
          rosterAlwaysOpen
        />
      </ResponsiveFormSurface>
    </>
  );
}
