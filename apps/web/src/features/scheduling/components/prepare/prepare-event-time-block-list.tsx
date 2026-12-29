import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  type CalendarDay,
  formatCalendarDay,
  formatDayAndMonth,
  formatWeekdayShort,
  now,
  today,
  weekdayIndex,
} from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { blockTitle } from '../participation-prepare.utils';
import type {
  BlockLeaf,
  BlockSummaryInput,
  PrepareEventTimeBlockListProps,
} from './prepare-event-time-block-list.types';
import { CancelledBadge } from '@/components/cancelled-badge';
import { RowActions, RowViewAction } from '@/components/row-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  GROUP_INDENT,
  GroupRowLabel,
  groupedRowProps,
  groupLeaves,
  leafIndentStep,
  MOBILE_RAIL,
  MobileGroupHeading,
  useGroupCollapse,
} from '@/components/ui/data-table-groups';
import type { GroupedGroupRow } from '@/components/ui/data-table-groups.types';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  dayOf,
  formatInstantOf,
  formatTimeOf,
} from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';

/** Week, then day, then time block. */
const WEEK_DEPTH = 0;
const DAYS_IN_WEEK = 7;
const LEVELS = [(leaf: BlockLeaf) => leaf.week, (leaf: BlockLeaf) => leaf.day];
const leafKey = (leaf: BlockLeaf) => leaf.block.eventTimeBlock.id;

function blockSummary({ block }: BlockSummaryInput): string {
  const shiftCount = block.shifts.length;
  const peopleCount = block.shifts.reduce(
    (total, shift) =>
      total +
      shift.requirements.reduce(
        (sum, requirement) => sum + requirement.peopleNeeded,
        0,
      ),
    0,
  );
  const shifts = pluralMessage({
    count: shiftCount,
    one: () => m.usual_setup_shift_count_one(),
    other: () => m.usual_setup_shift_count_other({ count: shiftCount }),
  });
  const people = pluralMessage({
    count: peopleCount,
    one: () => m.prepare_people_count_one(),
    other: () => m.prepare_people_count_other({ count: peopleCount }),
  });
  return m.prepare_row_summary({ shifts, people });
}

function weekEnd(week: CalendarDay): CalendarDay {
  return addCalendarDays({ day: week, days: DAYS_IN_WEEK - 1 });
}

/** Memoised: the route re-renders on every filter and roster change, the list
 * only when its own inputs do. */
export const PrepareEventTimeBlockList = memo(
  function PrepareEventTimeBlockList({
    events,
    ministryId,
    cycleId,
    selectedBlockId,
    compact = false,
    foldElapsedWeeks = false,
    cycleStart,
    cycleEnd,
  }: PrepareEventTimeBlockListProps) {
    const { churchTimezone } = useTimezone();
    const churchDay = today({ instant: now(), timeZone: churchTimezone });
    const isMobile = useMediaQuery('(max-width: 767px)');
    // The read is already in time order, so days and weeks arrive contiguous.
    const leaves = useMemo(
      () =>
        events.flatMap((event) =>
          event.eventTimeBlocks.map((block): BlockLeaf => {
            const day = dayOf({
              value: block.eventTimeBlock.startTime,
              timeZone: churchTimezone,
            });
            return {
              event,
              block,
              day,
              week: addCalendarDays({ day, days: -weekdayIndex({ day }) }),
              cancelled: block.cancelled,
            };
          }),
        ),
      [events, churchTimezone],
    );
    const rows = useMemo(
      () => groupLeaves({ leaves, levels: LEVELS, leafKey }),
      [leaves],
    );
    // Browsing folds the weeks already gone; a filtered list starts unfolded, so
    // every match it counts is on screen, and clearing it restores the browse folds.
    const browsing = useGroupCollapse({
      defaultCollapsed: foldElapsedWeeks
        ? leaves
            .map((leaf) => leaf.week)
            .filter((week) => weekEnd(week) < churchDay)
        : [],
    });
    const filtering = useGroupCollapse();
    const { setCollapsed, toggle, visible } = foldElapsedWeeks
      ? browsing
      : filtering;
    // Each new filter result opens unfolded: adjusted while rendering, not in an
    // effect, so a new result costs no extra commit.
    const [shown, setShown] = useState({ events, foldElapsedWeeks });
    if (
      shown.events !== events ||
      shown.foldElapsedWeeks !== foldElapsedWeeks
    ) {
      setShown({ events, foldElapsedWeeks });
      if (!foldElapsedWeeks) filtering.setCollapsed(new Set());
    }
    // Fresh rows on every render of this (memoised) list: cells also follow selection.
    const items = visible({ rows });
    const selectedPathKey = rows
      .find(
        (row) =>
          row.kind === 'leaf' &&
          row.leaf.block.eventTimeBlock.id === selectedBlockId,
      )
      ?.path.join('|');
    useEffect(() => {
      // The open block's week and day never stay folded (Anterior/Próximo can reach a folded one).
      if (!selectedPathKey) return;
      const keys = selectedPathKey.split('|');
      setCollapsed((current) =>
        keys.some((key) => current.has(key))
          ? new Set([...current].filter((key) => !keys.includes(key)))
          : current,
      );
    }, [selectedPathKey, setCollapsed]);

    function notServed() {
      return (
        <Badge variant="secondary" className="text-muted-foreground">
          {m.prepare_not_served()}
        </Badge>
      );
    }
    function needsHeadcount() {
      return (
        <Badge
          variant="outline"
          className="border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300"
        >
          {m.prepare_needs_headcount()}
        </Badge>
      );
    }
    function hasStatus({ block, event, cancelled }: BlockLeaf) {
      return Boolean(
        cancelled ||
          !event.generatedFromTemplate ||
          !block.included ||
          block.shifts.some((shift) => shift.flagged) ||
          block.shiftsChangedAfterAsk,
      );
    }
    function title({ event, block }: BlockLeaf) {
      return blockTitle({
        eventTitle: event.event.title,
        label: block.eventTimeBlock.label,
        startTime: formatTimeOf({
          value: block.eventTimeBlock.startTime,
          timeZone: churchTimezone,
        }),
      });
    }
    /** `10:30 – 12:30`; the day comes from its group, so only a block that
     * crosses midnight names its end date. */
    function timeRange({ block }: Pick<BlockLeaf, 'block'>) {
      const { startTime, endTime } = block.eventTimeBlock;
      const sameDay =
        dayOf({ value: startTime, timeZone: churchTimezone }) ===
        dayOf({ value: endTime, timeZone: churchTimezone });
      const end = sameDay
        ? formatTimeOf({ value: endTime, timeZone: churchTimezone })
        : formatInstantOf({ value: endTime, timeZone: churchTimezone });
      return `${formatTimeOf({ value: startTime, timeZone: churchTimezone })} – ${end}`;
    }
    function statusBadges(leaf: BlockLeaf) {
      const { block, event } = leaf;
      if (leaf.cancelled) return <CancelledBadge />;
      return (
        <span className="inline-flex flex-wrap items-center gap-2">
          {!event.generatedFromTemplate ? (
            <Badge variant="outline">{m.prepare_one_off()}</Badge>
          ) : null}
          {!block.included
            ? notServed()
            : block.shifts.some((shift) => shift.flagged)
              ? needsHeadcount()
              : null}
          {block.shiftsChangedAfterAsk ? (
            <Badge variant="outline">{m.prepare_answers_coverage_note()}</Badge>
          ) : null}
        </span>
      );
    }
    /** The one token a narrowed row has room for: what most needs a decision. */
    function primaryStatus({ block, cancelled }: BlockLeaf) {
      if (cancelled) return <CancelledBadge />;
      if (!block.included) return notServed();
      if (block.shifts.some((shift) => shift.flagged)) return needsHeadcount();
      return null;
    }
    function weekLabel(week: CalendarDay) {
      const end = weekEnd(week);
      return m.cycle_review_week({
        start: formatCalendarDay({
          day: cycleStart && week < cycleStart ? cycleStart : week,
        }),
        end: formatCalendarDay({
          day: cycleEnd && end > cycleEnd ? cycleEnd : end,
        }),
      });
    }
    function dayLabel(day: CalendarDay) {
      const date = `${formatWeekdayShort({ day, locale: getLocale() })} ${formatDayAndMonth({ day })}`;
      return day === churchDay ? `${m.my_schedule_today()} · ${date}` : date;
    }
    function groupLabel(group: GroupedGroupRow<BlockLeaf>) {
      return group.depth === WEEK_DEPTH
        ? weekLabel(group.leaf.week)
        : dayLabel(group.leaf.day);
    }
    function isPast({ day }: BlockLeaf) {
      return day < churchDay;
    }
    /** The row's one way in, as on every other list: the eye at its end.
     * It carries the row's id, so closing a block returns focus here. */
    function openAction(leaf: BlockLeaf) {
      if (leaf.cancelled) return null;
      const { id } = leaf.block.eventTimeBlock;
      return (
        <RowActions>
          <RowViewAction
            label={m.row_actions_view_label({ name: title(leaf) })}
            render={
              <Link
                id={isMobile ? undefined : `event-time-block-${id}`}
                data-testid={
                  isMobile ? undefined : `prepare-event-time-block-row-${id}`
                }
                to="/app/schedules/$ministryId/$cycleId/slots/$timeSlotId"
                params={{ ministryId, cycleId, timeSlotId: id }}
                search={(previous) => previous}
                aria-current={id === selectedBlockId ? 'page' : undefined}
              />
            }
          />
        </RowActions>
      );
    }
    /** The phone card: the whole card opens the block. */
    function mobileCard(leaf: BlockLeaf) {
      const { block } = leaf;
      const { id } = block.eventTimeBlock;
      const selected = id === selectedBlockId;
      const content = (
        <span className="min-w-0 flex-1 space-y-1">
          <span
            className={cn(
              'block break-words',
              selected ? 'font-bold' : 'font-medium',
              leaf.cancelled && 'line-through',
            )}
          >
            <span className="tabular-nums">{timeRange(leaf)}</span>{' '}
            <span>{title(leaf)}</span>
          </span>
          {/* An unserved or cancelled block says so in its badge. */}
          {!block.included || leaf.cancelled ? null : (
            <span className="block text-muted-foreground text-xs">
              {blockSummary({ block })}
            </span>
          )}
          {hasStatus(leaf) ? statusBadges(leaf) : null}
        </span>
      );
      const cardClassName =
        'surface-subtle radius-control flex scroll-mt-(--app-topbar-h) items-center gap-3 p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';
      // Nothing to open on a cancelled block: the card reads, it does not link.
      if (leaf.cancelled)
        return (
          <div
            id={isMobile ? `event-time-block-${id}` : undefined}
            data-testid={
              isMobile ? `prepare-event-time-block-row-${id}` : undefined
            }
            className={cn(cardClassName, 'text-muted-foreground')}
          >
            {content}
          </div>
        );
      return (
        <Link
          // On a phone the card is the row; on desktop the table's Abrir is.
          id={isMobile ? `event-time-block-${id}` : undefined}
          data-testid={
            isMobile ? `prepare-event-time-block-row-${id}` : undefined
          }
          to="/app/schedules/$ministryId/$cycleId/slots/$timeSlotId"
          params={{ ministryId, cycleId, timeSlotId: id }}
          search={(previous) => previous}
          aria-current={selected ? 'page' : undefined}
          className={cn(
            // Returning scrolls the card in clear of the sticky mobile top bar.
            cardClassName,
            selected && 'bg-accent/60',
            isPast(leaf) && 'text-muted-foreground',
          )}
        >
          {content}
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        </Link>
      );
    }
    const showStatus = leaves.some(hasStatus);
    const columns: DataTableColumn[] = [
      { id: 'time', name: m.prepare_table_time() },
      { id: 'event', name: m.prepare_table_event(), isRowHeader: true },
      // Beside an open block: time, event and Abrir; one status rides with the title.
      ...(compact
        ? []
        : [
            { id: 'people', name: m.prepare_table_people() },
            ...(showStatus
              ? [{ id: 'status', name: m.prepare_table_status() }]
              : []),
          ]),
      { id: 'actions', name: m.people_column_actions() },
    ];
    const groupKeys = rows.flatMap((row) =>
      row.kind === 'group' ? [row.key] : [],
    );
    return (
      <Card className="surface-panel">
        <CardContent className="space-y-3">
          {groupKeys.length > 0 ? (
            // As My schedule and the Cycle review: fold or unfold every week and day at once.
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 md:min-h-0"
                onClick={() => setCollapsed(new Set())}
              >
                {m.cycle_review_expand_all()}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 md:min-h-0"
                onClick={() => setCollapsed(new Set(groupKeys))}
              >
                {m.cycle_review_collapse_all()}
              </Button>
            </div>
          ) : null}
          <DataTable
            aria-label={m.prepare_table_event()}
            items={items}
            columns={columns}
            // Cells read these besides their row; react-aria re-renders rows only when they change.
            dependencies={[selectedBlockId, churchDay, isMobile, toggle]}
            rowId={({ item }) =>
              item.kind === 'group'
                ? `prepare-${item.depth === WEEK_DEPTH ? 'week' : 'day'}-${item.key}`
                : `prepare-table-${item.leaf.block.eventTimeBlock.id}`
            }
            {...groupedRowProps<BlockLeaf>({
              nestLeaves: true,
              isSelected: ({ leaf }) =>
                leaf.block.eventTimeBlock.id === selectedBlockId,
              leafClassName: ({ leaf }) =>
                isPast(leaf) || leaf.cancelled
                  ? 'text-muted-foreground'
                  : undefined,
            })}
            renderCell={({ item, column }) => {
              if (item.kind === 'group')
                return (
                  <GroupRowLabel
                    item={item}
                    label={groupLabel(item)}
                    name={groupLabel(item)}
                    onToggle={toggle}
                  />
                );
              const { leaf } = item;
              const { block } = leaf;
              const selected = block.eventTimeBlock.id === selectedBlockId;
              if (column.id === 'time')
                return (
                  <span
                    className={cn(
                      'block whitespace-nowrap tabular-nums',
                      GROUP_INDENT[
                        leafIndentStep({ depth: item.depth, nested: true })
                      ],
                    )}
                  >
                    {timeRange(leaf)}
                  </span>
                );
              if (column.id === 'event')
                return (
                  <span
                    className={cn(
                      // Narrowed beside a block the row stays one line: the title takes
                      // the room the column has and truncates only past it, never the status.
                      compact
                        ? 'grid grid-cols-[minmax(0,auto)_auto] items-center justify-start gap-2'
                        : 'inline-flex items-center gap-1',
                      selected ? 'font-bold' : 'font-medium',
                    )}
                  >
                    <span
                      className={cn(
                        compact && 'truncate',
                        leaf.cancelled && 'line-through',
                      )}
                      title={compact ? title(leaf) : undefined}
                    >
                      {title(leaf)}
                    </span>
                    {compact ? (
                      <span className="font-normal">{primaryStatus(leaf)}</span>
                    ) : null}
                    {selected && !compact ? (
                      <ChevronRightIcon
                        className="size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                );
              if (column.id === 'people')
                return (
                  <span className="text-muted-foreground">
                    {block.included && !leaf.cancelled
                      ? blockSummary({ block })
                      : '—'}
                  </span>
                );
              if (column.id === 'status') return statusBadges(leaf);
              return openAction(leaf);
            }}
            renderMobileCard={({ item }) =>
              item.kind === 'group' ? (
                <MobileGroupHeading
                  item={item}
                  label={groupLabel(item)}
                  // Weeks sit straight under the page's h1.
                  headingLevel={2}
                  onToggle={toggle}
                />
              ) : (
                <div className={MOBILE_RAIL[item.depth]}>
                  {mobileCard(item.leaf)}
                </div>
              )
            }
          />
        </CardContent>
      </Card>
    );
  },
);
