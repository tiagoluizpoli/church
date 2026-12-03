import { m } from '@church/i18n/messages';
import {
  formatCalendarDay,
  formatDayAndMonth,
  parseCalendarDay,
} from '@church/time';
import { LockIcon } from 'lucide-react';
import {
  ProtoHeaderCount,
  useProtoBoard,
} from './swap-request/swap-request-board.prototype';
import { SyncedAgoLabel } from './synced-ago-label';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { WorkspaceIntroPanel } from '@/components/workspace-page';
import type {
  CycleBuilderHeaderProps,
  FormatCycleDateRangeInput,
} from '@/features/scheduling/components/builder/cycle-builder-header.types';
import { scheduleStageLabel } from '@/features/scheduling/components/prepare/schedule-rows';
import { toCycleDayKey } from '@/shared/utils/date';

/**
 * The cycle's own window, read as dates rather than instants — a cycle
 * boundary is a CalendarDay, never a time of day, so no timezone conversion
 * applies here (unlike Event/time block/shift bounds, which do need the Church
 * Timezone). Formatted through the seam's own CalendarDay formatters, never a
 * raw `Date` or the browser locale.
 */
export function formatCycleDateRange({
  startDate,
  endDate,
}: FormatCycleDateRangeInput): string | undefined {
  if (!(startDate && endDate)) return undefined;
  const start = parseCalendarDay({ value: toCycleDayKey(startDate) });
  const end = parseCalendarDay({ value: toCycleDayKey(endDate) });
  return `${formatDayAndMonth({ day: start })} – ${formatCalendarDay({ day: end })}`;
}

/**
 * What used to sit here was a bespoke `<header>` — its own type scale, no
 * card, no page shell — while every other scheduling screen (Planning,
 * Prepare) sits inside `WorkspaceIntroPanel`. That made the builder read as
 * a different product mid-workflow. This now renders through the same shell.
 * It holds counters and badges (top right, as everywhere); the Respostas and
 * Vagas meters and every action sit in the action row below.
 */
export function CycleBuilderHeader({
  cycleName,
  cycleStartDate,
  cycleEndDate,
  counts,
  stage,
  openSwapRequestCount = 0,
  unsentCount = 0,
  pastCycle = false,
  syncedAt,
  isRefreshing,
}: CycleBuilderHeaderProps) {
  const proto = useProtoBoard();
  const dateRange = formatCycleDateRange({
    startDate: cycleStartDate,
    endDate: cycleEndDate,
  });
  const range = dateRange ?? m.builder_header_no_dates();
  // "date range · stage", as the Schedule page's own line.
  const description = stage
    ? `${range} · ${scheduleStageLabel({ stage })}`
    : range;

  return (
    <div data-testid="cycle-builder-header">
      <WorkspaceIntroPanel
        title={cycleName ?? m.builder_header_title()}
        description={description}
        autoFocusTitle
        aside={
          // Top right, as every other page's header badges.
          <div className="flex flex-col gap-1.5 xl:items-end">
            <div className="flex flex-wrap gap-2 md:justify-end [&>div]:whitespace-nowrap">
              <HeaderStatChip
                testIdOnValue
                testId="cycle-builder-event-count"
                label={m.builder_header_events()}
                value={counts.eventCount}
              />
              <HeaderStatChip
                testIdOnValue
                testId="cycle-builder-event-time-block-count"
                label={m.builder_header_time_blocks()}
                value={counts.eventTimeBlockCount}
              />
              <HeaderStatChip
                testIdOnValue
                testId="cycle-builder-shift-count"
                label={m.builder_header_shifts()}
                value={counts.shiftCount}
              />
              {/* Assignments, not covered places: over a Shift's target it reads
                higher than the Escala meter's vagas preenchidas. */}
              <HeaderStatChip
                testIdOnValue
                testId="cycle-builder-assigned-count"
                label={m.builder_header_assigned()}
                value={counts.assignedCount}
              />
              {/* Information only: the requests open on the board, and Enviar
                atualizações sits in the action row. A past Cycle is a record: neither shows. */}
              <ProtoHeaderCount />
              {!proto && !pastCycle && openSwapRequestCount > 0 ? (
                <HeaderStatChip
                  testIdOnValue
                  testId="cycle-builder-swap-request-count"
                  label={m.builder_header_swap_requests()}
                  value={openSwapRequestCount}
                />
              ) : null}
              {!pastCycle && unsentCount > 0 ? (
                <HeaderStatChip
                  testIdOnValue
                  testId="cycle-builder-unsent-count"
                  label={m.builder_header_unsent()}
                  value={unsentCount}
                />
              ) : null}
            </div>
            {/* The only place a background refetch is attributable. */}
            <p className="text-muted-foreground text-xs xl:text-right">
              <SyncedAgoLabel syncedAt={syncedAt} isRefreshing={isRefreshing} />
            </p>
          </div>
        }
      >
        {pastCycle ? (
          <p
            className="flex items-center gap-1.5 text-muted-foreground text-sm"
            data-testid="cycle-builder-past-lock"
          >
            <LockIcon className="size-4 shrink-0" aria-hidden="true" />
            {m.builder_header_past_lock()}
          </p>
        ) : null}
      </WorkspaceIntroPanel>
    </div>
  );
}
